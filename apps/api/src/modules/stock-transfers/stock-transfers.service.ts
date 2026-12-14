import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type AuthUser,
  type CancelTransferInput,
  type CreateStockTransferInput,
  type DispatchTransferInput,
  hasGlobalPermission,
  hasPermission,
  locationsWithPermission,
  type Permission,
  PERMISSIONS,
  type ReceiveTransferInput,
  type ResolveTransferInput,
  type StockTransfer,
  type StockTransferPage,
  type StockTransferQuery,
  type StockTransferSummary,
  toOffset,
  toPage,
  type TransferActionCount,
  variantLabel,
} from '@bag-erp/shared';
import { rejection } from '../../common/errors/reject.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { CountersService } from '../catalog/counters.service.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { assertAt, assertStockLocation } from '../inventory/stock-scope.js';
import { audienceOf, TransferEventsService } from './transfer-events.service.js';
import { SettingsService } from '../settings/settings.service.js';

type Tx = Prisma.TransactionClient;
type Person = { id: string; fullName: string };

const OPTION = { select: { name: true } } as const;
const REFERENCE = 'stock_transfer';
const PLACE = { select: { id: true, code: true, name: true } } as const;

const SUMMARY_SELECT = {
  id: true,
  number: true,
  kind: true,
  status: true,
  discrepancy: true,
  requestedAt: true,
  requestedById: true,
  updatedAt: true,
  fromLocation: PLACE,
  toLocation: PLACE,
  lines: {
    select: { requested: true, variant: { select: { product: { select: { name: true } } } } },
    orderBy: { id: 'asc' },
  },
} satisfies Prisma.StockTransferSelect;
type SummaryRow = Prisma.StockTransferGetPayload<{ select: typeof SUMMARY_SELECT }>;

interface Locked {
  kind: 'STANDARD' | 'INSTANT';
  status: string;
  discrepancy: string;
  from: string;
  to: string;
  requestedBy: string;
  dispatchedBy: string | null;
  receivedBy: string | null;
}

const notFound = () => rejection(HttpStatus.NOT_FOUND, 'TRANSFER_NOT_FOUND', 'No such transfer');
const wrongState = (message: string) => rejection(HttpStatus.CONFLICT, 'TRANSFER_STATE', message);

/**
 * Goods moving between two places. A standard transfer is approved, sent and
 * received; an instant one (a customer waiting) is sent and received only.
 * Sending takes the goods out of the source's stock; receiving puts what
 * arrived into the destination's. Anything short stays open as a
 * discrepancy until a manager at the destination says what became of it.
 */
@Injectable()
export class StockTransfersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly counters: CountersService,
    private readonly inventory: InventoryService,
    private readonly events: TransferEventsService,
    private readonly settings: SettingsService,
  ) {}

  async list(actor: AuthUser, query: StockTransferQuery): Promise<StockTransferPage> {
    const where = this.listWhere(actor, query);
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.stockTransfer.findMany({
        where,
        select: SUMMARY_SELECT,
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        ...toOffset(query),
      }),
      this.prisma.stockTransfer.count({ where }),
    ]);
    const people = await this.people(rows.map((row) => row.requestedById));
    return toPage(
      rows.map((row) => this.summary(row, people)),
      total,
      query,
    );
  }

  async actionCount(actor: AuthUser): Promise<TransferActionCount> {
    const action = this.actionWhere(actor);
    if (!action) {
      return { count: 0 };
    }
    return {
      count: await this.prisma.stockTransfer.count({
        where: { AND: [this.visibleWhere(actor), action] },
      }),
    };
  }

  async get(actor: AuthUser, id: string): Promise<StockTransfer> {
    const selfOk = await this.settings.maySelfApprove(actor);
    const row = await this.prisma.stockTransfer.findUnique({
      where: { id },
      select: {
        ...SUMMARY_SELECT,
        fromLocationId: true,
        toLocationId: true,
        note: true,
        approvedAt: true,
        approvedById: true,
        dispatchedAt: true,
        dispatchedById: true,
        receivedAt: true,
        receivedById: true,
        receiveNote: true,
        cancelledAt: true,
        cancelledById: true,
        cancelReason: true,
        resolution: true,
        resolvedAt: true,
        resolvedById: true,
        resolutionNote: true,
        lines: {
          select: {
            variantId: true,
            requested: true,
            dispatched: true,
            received: true,
            unitCost: true,
            variant: {
              select: {
                sku: true,
                barcode: true,
                color: OPTION,
                size: OPTION,
                material: OPTION,
                product: { select: { name: true } },
              },
            },
          },
          orderBy: { id: 'asc' },
        },
      },
    });
    if (!row || !this.sees(actor, row.fromLocationId, row.toLocationId)) {
      throw notFound();
    }
    const people = await this.people(
      [
        row.requestedById,
        row.approvedById,
        row.dispatchedById,
        row.receivedById,
        row.cancelledById,
        row.resolvedById,
      ].filter((person): person is string => person !== null),
    );
    const onHand = new Map(
      (
        await this.prisma.stockLevel.findMany({
          where: {
            locationId: row.fromLocationId,
            variantId: { in: row.lines.map((line) => line.variantId) },
          },
          select: { variantId: true, qtyOnHand: true },
        })
      ).map((level) => [level.variantId, level.qtyOnHand]),
    );
    const seesCost = hasGlobalPermission(actor, PERMISSIONS.COST_VIEW);
    const step = (at: Date | null, by: string | null) =>
      at ? { at: at.toISOString(), by: (by && people.get(by)) || null } : null;
    const locked: Locked = {
      kind: row.kind,
      status: row.status,
      discrepancy: row.discrepancy,
      from: row.fromLocationId,
      to: row.toLocationId,
      requestedBy: row.requestedById,
      dispatchedBy: row.dispatchedById,
      receivedBy: row.receivedById,
    };
    return {
      ...this.summary(row, people),
      note: row.note,
      lines: row.lines.map((line) => ({
        variantId: line.variantId,
        productName: line.variant.product.name,
        variantLabel: variantLabel(line.variant),
        sku: line.variant.sku,
        barcode: line.variant.barcode,
        requested: line.requested,
        dispatched: line.dispatched,
        received: line.received,
        availableAtSource: onHand.get(line.variantId) ?? 0,
        ...(seesCost ? { unitCost: line.unitCost?.toFixed(4) ?? null } : {}),
      })),
      approved: step(row.approvedAt, row.approvedById),
      dispatched: step(row.dispatchedAt, row.dispatchedById),
      received: step(row.receivedAt, row.receivedById),
      receiveNote: row.receiveNote,
      cancelled:
        row.cancelledAt && row.cancelReason
          ? {
              at: row.cancelledAt.toISOString(),
              by: (row.cancelledById && people.get(row.cancelledById)) || null,
              reason: row.cancelReason,
            }
          : null,
      resolved:
        row.resolvedAt && row.resolution
          ? {
              at: row.resolvedAt.toISOString(),
              by: (row.resolvedById && people.get(row.resolvedById)) || null,
              resolution: row.resolution,
              note: row.resolutionNote,
            }
          : null,
      can: {
        approve: this.mayApprove(actor, locked, selfOk),
        dispatch: this.mayDispatch(actor, locked),
        receive: this.mayReceive(actor, locked, selfOk),
        cancel: this.mayCancel(actor, locked),
        resolve: this.mayResolve(actor, locked, selfOk),
      },
    };
  }

  async create(actor: AuthUser, input: CreateStockTransferInput): Promise<StockTransfer> {
    if (input.kind === 'INSTANT') {
      // Asked for by the store where the customer is waiting.
      assertAt(actor, PERMISSIONS.TRANSFER_REQUEST, input.toLocationId);
    } else if (
      !hasPermission(actor, PERMISSIONS.TRANSFER_REQUEST, input.toLocationId) &&
      !hasPermission(actor, PERMISSIONS.TRANSFER_REQUEST, input.fromLocationId)
    ) {
      throw rejection(HttpStatus.FORBIDDEN, 'PERMISSION_DENIED', 'Not allowed at these locations');
    }
    await assertStockLocation(this.prisma, input.fromLocationId);
    await assertStockLocation(this.prisma, input.toLocationId);
    if (input.kind === 'INSTANT') {
      const destination = await this.prisma.location.findUnique({
        where: { id: input.toLocationId },
        select: { type: true },
      });
      if (destination?.type !== 'STORE') {
        throw rejection(
          HttpStatus.BAD_REQUEST,
          'INSTANT_TO_STORE_ONLY',
          'An instant transfer goes to a store, where the customer is waiting',
        );
      }
    }
    const found = await this.prisma.productVariant.count({
      where: { id: { in: input.lines.map((line) => line.variantId) } },
    });
    if (found !== input.lines.length) {
      throw rejection(HttpStatus.BAD_REQUEST, 'VARIANT_NOT_FOUND', 'A chosen item does not exist');
    }
    // Whoever may approve transfers out of the source has approved by asking.
    const approved =
      input.kind === 'STANDARD' &&
      hasPermission(actor, PERMISSIONS.TRANSFER_APPROVE, input.fromLocationId);

    const id = await this.prisma.$transaction(async (tx) => {
      const number = `TRF-${String(await this.counters.next('stock_transfer', tx)).padStart(5, '0')}`;
      const now = new Date();
      const created = await tx.stockTransfer.create({
        data: {
          number,
          kind: input.kind,
          status: approved ? 'APPROVED' : 'REQUESTED',
          fromLocationId: input.fromLocationId,
          toLocationId: input.toLocationId,
          note: input.note,
          requestedById: actor.id,
          requestedAt: now,
          ...(approved ? { approvedById: actor.id, approvedAt: now } : {}),
          lines: {
            create: input.lines.map((line) => ({
              variantId: line.variantId,
              requested: line.quantity,
            })),
          },
        },
        select: { id: true },
      });
      await this.record(tx, actor, 'transfer.request', created.id, input.toLocationId, {
        number,
        kind: input.kind,
        from: input.fromLocationId,
        to: input.toLocationId,
        units: input.lines.reduce((sum, line) => sum + line.quantity, 0),
        approved,
      });
      return created.id;
    });
    return this.afterChange(actor, id);
  }

  async approve(actor: AuthUser, id: string): Promise<StockTransfer> {
    await this.prisma.$transaction(async (tx) => {
      const locked = await this.lock(tx, actor, id);
      if (locked.kind !== 'STANDARD' || locked.status !== 'REQUESTED') {
        throw wrongState('Only a standard transfer waiting for approval can be approved');
      }
      assertAt(actor, PERMISSIONS.TRANSFER_APPROVE, locked.from);
      const selfApproved = locked.requestedBy === actor.id;
      if (selfApproved && !(await this.settings.maySelfApprove(actor))) {
        throw rejection(
          HttpStatus.FORBIDDEN,
          'CANNOT_DECIDE_OWN',
          'Someone other than whoever asked must approve it',
        );
      }
      await tx.stockTransfer.update({
        where: { id },
        data: { status: 'APPROVED', approvedById: actor.id, approvedAt: new Date() },
      });
      await this.record(tx, actor, 'transfer.approve', id, locked.from, { selfApproved });
    });
    return this.afterChange(actor, id);
  }

  async dispatch(
    actor: AuthUser,
    id: string,
    input: DispatchTransferInput,
  ): Promise<StockTransfer> {
    await this.prisma.$transaction(
      async (tx) => {
        const locked = await this.lock(tx, actor, id);
        if (!this.isReadyToSend(locked)) {
          throw wrongState(
            locked.kind === 'STANDARD' && locked.status === 'REQUESTED'
              ? 'This transfer is waiting for approval'
              : 'This transfer cannot be sent now',
          );
        }
        assertAt(actor, PERMISSIONS.TRANSFER_SEND, locked.from);
        const lines = await this.matchLines(tx, id, input.lines);
        const over = lines.filter((line) => line.quantity > line.requested);
        if (over.length > 0) {
          throw rejection(
            HttpStatus.BAD_REQUEST,
            'OVER_REQUESTED',
            'More than was asked for',
            over.map((line) => line.sku),
          );
        }
        if (lines.every((line) => line.quantity === 0)) {
          throw rejection(
            HttpStatus.BAD_REQUEST,
            'NOTHING_SENT',
            'Send at least one item, or cancel the transfer',
          );
        }
        const costs = new Map(
          (
            await tx.productVariant.findMany({
              where: { id: { in: lines.map((line) => line.variantId) } },
              select: { id: true, avgCost: true },
            })
          ).map((variant) => [variant.id, variant.avgCost]),
        );
        for (const line of lines) {
          await tx.stockTransferLine.update({
            where: { id: line.id },
            data: { dispatched: line.quantity, unitCost: costs.get(line.variantId) ?? null },
          });
        }
        await this.inventory.post(tx, {
          kind: 'TRANSFER_OUT',
          lines: lines
            .filter((line) => line.quantity > 0)
            .map((line) => ({
              locationId: locked.from,
              variantId: line.variantId,
              quantity: -line.quantity,
            })),
          reference: { type: REFERENCE, id },
          actorId: actor.id,
        });
        await tx.stockTransfer.update({
          where: { id },
          data: { status: 'DISPATCHED', dispatchedById: actor.id, dispatchedAt: new Date() },
        });
        await this.record(tx, actor, 'transfer.dispatch', id, locked.from, {
          units: lines.reduce((sum, line) => sum + line.quantity, 0),
        });
      },
      { timeout: 60_000 },
    );
    return this.afterChange(actor, id);
  }

  async receive(actor: AuthUser, id: string, input: ReceiveTransferInput): Promise<StockTransfer> {
    await this.prisma.$transaction(
      async (tx) => {
        const locked = await this.lock(tx, actor, id);
        if (locked.status !== 'DISPATCHED') {
          throw wrongState('Only goods on the way can be received');
        }
        assertAt(actor, PERMISSIONS.TRANSFER_RECEIVE, locked.to);
        const selfApproved = locked.dispatchedBy === actor.id;
        if (selfApproved && !(await this.settings.maySelfApprove(actor))) {
          throw rejection(
            HttpStatus.FORBIDDEN,
            'RECEIVER_IS_SENDER',
            'Someone other than whoever sent the goods must receive them',
          );
        }
        const lines = await this.matchLines(tx, id, input.lines);
        const over = lines.filter((line) => line.quantity > (line.dispatched ?? 0));
        if (over.length > 0) {
          throw rejection(
            HttpStatus.BAD_REQUEST,
            'OVER_DISPATCHED',
            'More than was sent',
            over.map((line) => line.sku),
          );
        }
        for (const line of lines) {
          await tx.stockTransferLine.update({
            where: { id: line.id },
            data: { received: line.quantity },
          });
        }
        const arrived = lines.filter((line) => line.quantity > 0);
        if (arrived.length > 0) {
          await this.inventory.post(tx, {
            kind: 'TRANSFER_IN',
            lines: arrived.map((line) => ({
              locationId: locked.to,
              variantId: line.variantId,
              quantity: line.quantity,
            })),
            reference: { type: REFERENCE, id },
            actorId: actor.id,
          });
        }
        const short = lines.some((line) => line.quantity < (line.dispatched ?? 0));
        await tx.stockTransfer.update({
          where: { id },
          data: {
            status: 'RECEIVED',
            discrepancy: short ? 'OPEN' : 'NONE',
            receivedById: actor.id,
            receivedAt: new Date(),
            receiveNote: input.note,
          },
        });
        await this.record(tx, actor, 'transfer.receive', id, locked.to, {
          selfApproved,
          units: lines.reduce((sum, line) => sum + line.quantity, 0),
          short,
        });
      },
      { timeout: 60_000 },
    );
    return this.afterChange(actor, id);
  }

  async cancel(actor: AuthUser, id: string, input: CancelTransferInput): Promise<StockTransfer> {
    await this.prisma.$transaction(async (tx) => {
      const locked = await this.lock(tx, actor, id);
      if (locked.status !== 'REQUESTED' && locked.status !== 'APPROVED') {
        throw wrongState('Goods already sent cannot be cancelled; receive what arrived');
      }
      if (!this.mayCancel(actor, locked)) {
        throw rejection(HttpStatus.FORBIDDEN, 'PERMISSION_DENIED', 'Not allowed to cancel this');
      }
      await tx.stockTransfer.update({
        where: { id },
        data: {
          status: 'CANCELLED',
          cancelledById: actor.id,
          cancelledAt: new Date(),
          cancelReason: input.reason,
        },
      });
      await this.record(tx, actor, 'transfer.cancel', id, locked.from, { reason: input.reason });
    });
    return this.afterChange(actor, id);
  }

  async resolve(actor: AuthUser, id: string, input: ResolveTransferInput): Promise<StockTransfer> {
    await this.prisma.$transaction(
      async (tx) => {
        const locked = await this.lock(tx, actor, id);
        if (locked.discrepancy !== 'OPEN') {
          throw wrongState('Nothing is missing on this transfer');
        }
        assertAt(actor, PERMISSIONS.STOCK_APPROVE, locked.to);
        const selfApproved = locked.receivedBy === actor.id;
        if (selfApproved && !(await this.settings.maySelfApprove(actor))) {
          throw rejection(
            HttpStatus.FORBIDDEN,
            'CANNOT_DECIDE_OWN',
            'Someone other than whoever received the goods must decide',
          );
        }
        const missing = (
          await tx.stockTransferLine.findMany({
            where: { transferId: id },
            select: { variantId: true, dispatched: true, received: true },
          })
        )
          .map((line) => ({
            variantId: line.variantId,
            quantity: (line.dispatched ?? 0) - (line.received ?? 0),
          }))
          .filter((line) => line.quantity > 0);
        if (input.resolution !== 'WRITTEN_OFF' && missing.length > 0) {
          const locationId = input.resolution === 'BACK_TO_SOURCE' ? locked.from : locked.to;
          await this.inventory.post(tx, {
            kind: 'TRANSFER_IN',
            lines: missing.map((line) => ({ ...line, locationId })),
            reference: { type: REFERENCE, id },
            actorId: actor.id,
          });
        }
        await tx.stockTransfer.update({
          where: { id },
          data: {
            discrepancy: 'RESOLVED',
            resolution: input.resolution,
            resolvedById: actor.id,
            resolvedAt: new Date(),
            resolutionNote: input.note,
          },
        });
        await this.record(tx, actor, 'transfer.resolve', id, locked.to, {
          selfApproved,
          resolution: input.resolution,
          units: missing.reduce((sum, line) => sum + line.quantity, 0),
        });
      },
      { timeout: 60_000 },
    );
    return this.afterChange(actor, id);
  }

  // Rules

  private isReadyToSend(locked: Pick<Locked, 'kind' | 'status'>): boolean {
    return (
      locked.status === 'APPROVED' || (locked.kind === 'INSTANT' && locked.status === 'REQUESTED')
    );
  }

  // `selfOk`: the owner may also decide what they started (SettingsService.maySelfApprove).
  private mayApprove(actor: AuthUser, locked: Locked, selfOk: boolean): boolean {
    return (
      locked.kind === 'STANDARD' &&
      locked.status === 'REQUESTED' &&
      (locked.requestedBy !== actor.id || selfOk) &&
      hasPermission(actor, PERMISSIONS.TRANSFER_APPROVE, locked.from)
    );
  }

  private mayDispatch(actor: AuthUser, locked: Locked): boolean {
    return (
      this.isReadyToSend(locked) && hasPermission(actor, PERMISSIONS.TRANSFER_SEND, locked.from)
    );
  }

  private mayReceive(actor: AuthUser, locked: Locked, selfOk: boolean): boolean {
    return (
      locked.status === 'DISPATCHED' &&
      (locked.dispatchedBy !== actor.id || selfOk) &&
      hasPermission(actor, PERMISSIONS.TRANSFER_RECEIVE, locked.to)
    );
  }

  /** The asker, the asking side, or the sending side (declining). */
  private mayCancel(actor: AuthUser, locked: Locked): boolean {
    return (
      (locked.status === 'REQUESTED' || locked.status === 'APPROVED') &&
      (locked.requestedBy === actor.id ||
        hasPermission(actor, PERMISSIONS.TRANSFER_REQUEST, locked.to) ||
        hasPermission(actor, PERMISSIONS.TRANSFER_SEND, locked.from) ||
        hasPermission(actor, PERMISSIONS.TRANSFER_APPROVE, locked.from))
    );
  }

  private mayResolve(actor: AuthUser, locked: Locked, selfOk: boolean): boolean {
    return (
      locked.discrepancy === 'OPEN' &&
      (locked.receivedBy !== actor.id || selfOk) &&
      hasPermission(actor, PERMISSIONS.STOCK_APPROVE, locked.to)
    );
  }

  // Queries

  private sees(actor: AuthUser, from: string, to: string): boolean {
    return (
      hasPermission(actor, PERMISSIONS.TRANSFER_VIEW, from) ||
      hasPermission(actor, PERMISSIONS.TRANSFER_VIEW, to)
    );
  }

  private visibleWhere(actor: AuthUser): Prisma.StockTransferWhereInput {
    const places = locationsWithPermission(actor, PERMISSIONS.TRANSFER_VIEW);
    return places === 'all'
      ? {}
      : { OR: [{ fromLocationId: { in: places } }, { toLocationId: { in: places } }] };
  }

  /** Transfers waiting on this user; `null` when the user can act on none. */
  private actionWhere(actor: AuthUser): Prisma.StockTransferWhereInput | null {
    const at = (permission: Permission, field: 'fromLocationId' | 'toLocationId') => {
      const places = locationsWithPermission(actor, permission);
      if (places === 'all') {
        return {};
      }
      return places.length > 0 ? { [field]: { in: places } } : null;
    };
    const clauses: Prisma.StockTransferWhereInput[] = [];
    const approve = at(PERMISSIONS.TRANSFER_APPROVE, 'fromLocationId');
    if (approve) {
      clauses.push({
        ...approve,
        kind: 'STANDARD',
        status: 'REQUESTED',
        requestedById: { not: actor.id },
      });
    }
    const send = at(PERMISSIONS.TRANSFER_SEND, 'fromLocationId');
    if (send) {
      clauses.push({
        ...send,
        OR: [{ status: 'APPROVED' }, { kind: 'INSTANT', status: 'REQUESTED' }],
      });
    }
    const receive = at(PERMISSIONS.TRANSFER_RECEIVE, 'toLocationId');
    if (receive) {
      clauses.push({ ...receive, status: 'DISPATCHED', dispatchedById: { not: actor.id } });
    }
    const resolve = at(PERMISSIONS.STOCK_APPROVE, 'toLocationId');
    if (resolve) {
      clauses.push({ ...resolve, discrepancy: 'OPEN', receivedById: { not: actor.id } });
    }
    return clauses.length > 0 ? { OR: clauses } : null;
  }

  private listWhere(actor: AuthUser, query: StockTransferQuery): Prisma.StockTransferWhereInput {
    const filters: Prisma.StockTransferWhereInput[] = [this.visibleWhere(actor)];
    if (query.view === 'action') {
      filters.push(this.actionWhere(actor) ?? { id: { in: [] } });
    } else if (query.view === 'transit') {
      filters.push({ status: 'DISPATCHED' });
    } else if (query.view === 'discrepancy') {
      filters.push({ discrepancy: 'OPEN' });
    }
    if (query.locationId) {
      filters.push({
        OR: [{ fromLocationId: query.locationId }, { toLocationId: query.locationId }],
      });
    }
    if (query.kind) {
      filters.push({ kind: query.kind });
    }
    return { AND: filters };
  }

  // Helpers

  /** Locks the transfer for the rest of the transaction. Unseen counts as missing. */
  private async lock(tx: Tx, actor: AuthUser, id: string): Promise<Locked> {
    const rows = await tx.$queryRaw<
      Array<{
        kind: 'STANDARD' | 'INSTANT';
        status: string;
        discrepancy: string;
        from: string;
        to: string;
        requested_by: string;
        dispatched_by: string | null;
        received_by: string | null;
      }>
    >`
      SELECT kind::text, status::text, discrepancy::text,
             from_location_id::text AS "from", to_location_id::text AS "to",
             requested_by_id::text AS requested_by, dispatched_by_id::text AS dispatched_by,
             received_by_id::text AS received_by
      FROM stock_transfers WHERE id = ${id}::uuid FOR UPDATE`;
    const row = rows[0];
    if (!row || !this.sees(actor, row.from, row.to)) {
      throw notFound();
    }
    return {
      kind: row.kind,
      status: row.status,
      discrepancy: row.discrepancy,
      from: row.from,
      to: row.to,
      requestedBy: row.requested_by,
      dispatchedBy: row.dispatched_by,
      receivedBy: row.received_by,
    };
  }

  /** The transfer's lines with the given counts; every line exactly once. */
  private async matchLines(
    tx: Tx,
    id: string,
    counts: Array<{ variantId: string; quantity: number }>,
  ) {
    const lines = await tx.stockTransferLine.findMany({
      where: { transferId: id },
      select: {
        id: true,
        variantId: true,
        requested: true,
        dispatched: true,
        variant: { select: { sku: true } },
      },
    });
    const given = new Map(counts.map((count) => [count.variantId, count.quantity]));
    if (lines.length !== given.size || lines.some((line) => !given.has(line.variantId))) {
      throw rejection(
        HttpStatus.BAD_REQUEST,
        'LINES_MISMATCH',
        'Give a count for every item on the transfer, and only those',
      );
    }
    return lines.map((line) => ({
      id: line.id,
      variantId: line.variantId,
      sku: line.variant.sku,
      requested: line.requested,
      dispatched: line.dispatched,
      quantity: given.get(line.variantId) ?? 0,
    }));
  }

  private async record(
    tx: Tx,
    actor: AuthUser,
    action: string,
    id: string,
    locationId: string,
    after: Prisma.InputJsonObject,
  ): Promise<void> {
    await this.audit.record(
      {
        action,
        actorUserId: actor.id,
        entityType: REFERENCE,
        entityId: id,
        locationId,
        after,
      },
      tx,
    );
  }

  /** Reads the transfer back and tells whoever must act next. */
  private async afterChange(actor: AuthUser, id: string): Promise<StockTransfer> {
    const transfer = await this.get(actor, id);
    this.events.publish(
      {
        transferId: transfer.id,
        number: transfer.number,
        kind: transfer.kind,
        status: transfer.status,
        discrepancy: transfer.discrepancy,
        from: transfer.from,
        to: transfer.to,
        firstItem: transfer.firstItem,
        units: transfer.units,
      },
      audienceOf({
        kind: transfer.kind,
        status: transfer.status,
        discrepancy: transfer.discrepancy,
        fromLocationId: transfer.from.id,
        toLocationId: transfer.to.id,
        people: [
          transfer.requestedBy?.id ?? null,
          transfer.approved?.by?.id ?? null,
          transfer.dispatched?.by?.id ?? null,
          transfer.received?.by?.id ?? null,
        ],
      }),
      actor.id,
    );
    return transfer;
  }

  private summary(row: SummaryRow, people: Map<string, Person>): StockTransferSummary {
    const first = row.lines[0]?.variant.product.name ?? '';
    return {
      id: row.id,
      number: row.number,
      kind: row.kind,
      status: row.status,
      discrepancy: row.discrepancy,
      from: row.fromLocation,
      to: row.toLocation,
      lineCount: row.lines.length,
      units: row.lines.reduce((sum, line) => sum + line.requested, 0),
      firstItem: first,
      requestedAt: row.requestedAt.toISOString(),
      requestedBy: people.get(row.requestedById) ?? null,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private async people(ids: string[]): Promise<Map<string, Person>> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.user.findMany({
      where: { id: { in: unique } },
      select: { id: true, fullName: true },
    });
    return new Map(rows.map((row) => [row.id, row]));
  }
}
