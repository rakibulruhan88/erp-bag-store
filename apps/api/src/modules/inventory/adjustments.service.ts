import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type Adjustment,
  type AdjustmentPage,
  type AdjustmentQuery,
  type AdjustmentSummary,
  type AuthUser,
  type DecideAdjustmentInput,
  hasGlobalPermission,
  hasPermission,
  type OpeningStockInput,
  PERMISSIONS,
  type RejectAdjustmentInput,
  type RequestAdjustmentInput,
  toOffset,
  toPage,
  variantLabel,
} from '@bag-erp/shared';
import { rejection } from '../../common/errors/reject.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { CountersService } from '../catalog/counters.service.js';
import { InventoryService } from './inventory.service.js';
import { assertAt, assertStockLocation, visibleLocations } from './stock-scope.js';
import { SettingsService } from '../settings/settings.service.js';

const OPTION = { select: { name: true } } as const;

const SUMMARY_SELECT = {
  id: true,
  number: true,
  reason: true,
  status: true,
  note: true,
  requestedById: true,
  requestedAt: true,
  decidedById: true,
  decidedAt: true,
  decisionNote: true,
  location: { select: { id: true, code: true, name: true } },
  items: { select: { quantity: true } },
} satisfies Prisma.StockAdjustmentSelect;

type SummaryRow = Prisma.StockAdjustmentGetPayload<{ select: typeof SUMMARY_SELECT }>;

const notFound = () =>
  rejection(HttpStatus.NOT_FOUND, 'ADJUSTMENT_NOT_FOUND', 'No such adjustment');
const REFERENCE = 'stock_adjustment';

/**
 * Changes to stock made by hand, each with its reason. A request moves no
 * stock; approval by someone other than the requester does. Opening stock is
 * the exception: entered by someone allowed to, it applies at once.
 */
@Injectable()
export class AdjustmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly counters: CountersService,
    private readonly inventory: InventoryService,
    private readonly settings: SettingsService,
  ) {}

  async list(actor: AuthUser, query: AdjustmentQuery): Promise<AdjustmentPage> {
    const where: Prisma.StockAdjustmentWhereInput = {
      AND: [
        { locationId: visibleLocations(actor) ?? {} },
        query.locationId ? { locationId: query.locationId } : {},
        query.status ? { status: query.status } : {},
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.stockAdjustment.findMany({
        where,
        select: SUMMARY_SELECT,
        orderBy: [{ requestedAt: 'desc' }, { id: 'desc' }],
        ...toOffset(query),
      }),
      this.prisma.stockAdjustment.count({ where }),
    ]);
    const people = await this.people(
      rows.flatMap((row) => [row.requestedById, row.decidedById ?? []].flat()),
    );
    return toPage(
      rows.map((row) => this.summary(row, people)),
      total,
      query,
    );
  }

  async get(actor: AuthUser, id: string): Promise<Adjustment> {
    const row = await this.prisma.stockAdjustment.findUnique({
      where: { id },
      select: {
        ...SUMMARY_SELECT,
        stockCount: { select: { id: true, number: true } },
        items: {
          select: {
            variantId: true,
            quantity: true,
            unitCost: true,
            variant: {
              select: {
                sku: true,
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
    if (!row || !hasPermission(actor, PERMISSIONS.STOCK_VIEW, row.location.id)) {
      throw notFound();
    }
    const selfOk = await this.settings.maySelfApprove(actor);
    const levels = new Map(
      (
        await this.prisma.stockLevel.findMany({
          where: {
            locationId: row.location.id,
            variantId: { in: row.items.map((item) => item.variantId) },
          },
          select: { variantId: true, qtyOnHand: true },
        })
      ).map((level) => [level.variantId, level.qtyOnHand]),
    );
    const people = await this.people([row.requestedById, row.decidedById ?? []].flat());
    const seesCost = hasGlobalPermission(actor, PERMISSIONS.COST_VIEW);
    return {
      ...this.summary(row, people),
      decisionNote: row.decisionNote,
      stockCount: row.stockCount,
      canDecide:
        row.status === 'PENDING' &&
        (row.requestedById !== actor.id || selfOk) &&
        hasPermission(actor, PERMISSIONS.STOCK_APPROVE, row.location.id),
      items: row.items.map((item) => ({
        variantId: item.variantId,
        productName: item.variant.product.name,
        variantLabel: variantLabel(item.variant),
        sku: item.variant.sku,
        quantity: item.quantity,
        onHand: levels.get(item.variantId) ?? 0,
        ...(seesCost ? { unitCost: item.unitCost?.toFixed(2) ?? null } : {}),
      })),
    };
  }

  async request(actor: AuthUser, input: RequestAdjustmentInput): Promise<Adjustment> {
    assertAt(actor, PERMISSIONS.STOCK_ADJUST, input.locationId);
    await assertStockLocation(this.prisma, input.locationId);
    await this.assertVariants(input.lines.map((line) => line.variantId));

    const id = await this.prisma.$transaction(
      async (tx) => (await this.createRequest(tx, actor, input)).id,
    );
    return this.get(actor, id);
  }

  /**
   * Writes a pending request inside the caller's transaction. The caller has
   * checked the location and the items. A stock count uses it for its
   * differences, which may be more lines than a form allows.
   */
  async createRequest(
    tx: Prisma.TransactionClient,
    actor: AuthUser,
    input: {
      locationId: string;
      reason: 'DAMAGED' | 'LOST' | 'FOUND' | 'COUNT_CORRECTION' | 'OTHER';
      note: string | null;
      lines: { variantId: string; quantity: number }[];
    },
  ): Promise<{ id: string; number: string }> {
    const number = await this.nextNumber(tx);
    const created = await tx.stockAdjustment.create({
      data: {
        number,
        locationId: input.locationId,
        reason: input.reason,
        note: input.note,
        requestedById: actor.id,
        items: {
          create: input.lines.map((line) => ({
            variantId: line.variantId,
            quantity: line.quantity,
          })),
        },
      },
      select: { id: true },
    });
    await this.audit.record(
      {
        action: 'stock.adjustment_request',
        actorUserId: actor.id,
        entityType: 'stock_adjustment',
        entityId: created.id,
        locationId: input.locationId,
        after: { number, reason: input.reason, lines: input.lines.length },
      },
      tx,
    );
    return { id: created.id, number };
  }

  /** Applies a pending request: stock moves now, or not at all if it would go below zero. */
  async approve(actor: AuthUser, id: string, input: DecideAdjustmentInput): Promise<Adjustment> {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.lockPending(tx, actor, id);
      await this.inventory.post(tx, {
        kind: 'ADJUSTMENT',
        lines: row.items.map((item) => ({
          locationId: row.locationId,
          variantId: item.variantId,
          quantity: item.quantity,
        })),
        reference: { type: REFERENCE, id },
        actorId: actor.id,
      });
      await tx.stockAdjustment.update({
        where: { id },
        data: {
          status: 'APPROVED',
          decidedById: actor.id,
          decidedAt: new Date(),
          decisionNote: input.note,
        },
      });
      await this.audit.record(
        {
          action: 'stock.adjustment_approve',
          actorUserId: actor.id,
          entityType: 'stock_adjustment',
          entityId: id,
          locationId: row.locationId,
          after: { number: row.number, note: input.note, selfApproved: row.selfApproved },
        },
        tx,
      );
    });
    return this.get(actor, id);
  }

  async reject(actor: AuthUser, id: string, input: RejectAdjustmentInput): Promise<Adjustment> {
    await this.prisma.$transaction(async (tx) => {
      const row = await this.lockPending(tx, actor, id);
      await tx.stockAdjustment.update({
        where: { id },
        data: {
          status: 'REJECTED',
          decidedById: actor.id,
          decidedAt: new Date(),
          decisionNote: input.note,
        },
      });
      await this.audit.record(
        {
          action: 'stock.adjustment_reject',
          actorUserId: actor.id,
          entityType: 'stock_adjustment',
          entityId: id,
          locationId: row.locationId,
          after: { number: row.number, note: input.note, selfApproved: row.selfApproved },
        },
        tx,
      );
    });
    return this.get(actor, id);
  }

  /**
   * The stock a location starts with, entered from the paper books. Applies at
   * once and sets the average cost from the costs given.
   */
  async opening(actor: AuthUser, input: OpeningStockInput): Promise<Adjustment> {
    assertAt(actor, PERMISSIONS.STOCK_OPENING, input.locationId);
    await assertStockLocation(this.prisma, input.locationId);
    await this.assertVariants(input.lines.map((line) => line.variantId));

    const id = await this.prisma.$transaction(
      async (tx) => {
        const number = await this.nextNumber(tx);
        const now = new Date();
        const created = await tx.stockAdjustment.create({
          data: {
            number,
            locationId: input.locationId,
            reason: 'OPENING',
            note: input.note,
            status: 'APPROVED',
            requestedById: actor.id,
            decidedById: actor.id,
            decidedAt: now,
            items: {
              create: input.lines.map((line) => ({
                variantId: line.variantId,
                quantity: line.quantity,
                unitCost: line.unitCost,
              })),
            },
          },
          select: { id: true },
        });
        await this.inventory.post(tx, {
          kind: 'OPENING',
          lines: input.lines.map((line) => ({
            locationId: input.locationId,
            variantId: line.variantId,
            quantity: line.quantity,
            unitCost: line.unitCost === null ? null : new Prisma.Decimal(line.unitCost),
          })),
          reference: { type: REFERENCE, id: created.id },
          actorId: actor.id,
        });
        await this.audit.record(
          {
            action: 'stock.opening',
            actorUserId: actor.id,
            entityType: 'stock_adjustment',
            entityId: created.id,
            locationId: input.locationId,
            after: {
              number,
              lines: input.lines.length,
              units: input.lines.reduce((sum, line) => sum + line.quantity, 0),
            },
          },
          tx,
        );
        return created.id;
      },
      { timeout: 60_000 },
    );
    return this.get(actor, id);
  }

  /** Locks a pending adjustment the actor may decide, or refuses. */
  private async lockPending(tx: Prisma.TransactionClient, actor: AuthUser, id: string) {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM stock_adjustments WHERE id = ${id}::uuid FOR UPDATE`;
    if (locked.length === 0) {
      throw notFound();
    }
    const row = await tx.stockAdjustment.findUniqueOrThrow({
      where: { id },
      select: {
        number: true,
        status: true,
        locationId: true,
        requestedById: true,
        items: { select: { variantId: true, quantity: true } },
      },
    });
    if (!hasPermission(actor, PERMISSIONS.STOCK_VIEW, row.locationId)) {
      throw notFound();
    }
    assertAt(actor, PERMISSIONS.STOCK_APPROVE, row.locationId);
    const own = row.requestedById === actor.id;
    if (own && !(await this.settings.maySelfApprove(actor))) {
      throw rejection(
        HttpStatus.FORBIDDEN,
        'CANNOT_DECIDE_OWN',
        'Someone other than the requester must decide',
      );
    }
    if (row.status !== 'PENDING') {
      throw rejection(
        HttpStatus.CONFLICT,
        'ADJUSTMENT_DECIDED',
        'This adjustment was already decided',
      );
    }
    return { ...row, selfApproved: own };
  }

  private async nextNumber(tx: Prisma.TransactionClient): Promise<string> {
    return `ADJ-${String(await this.counters.next('stock_adjustment', tx)).padStart(5, '0')}`;
  }

  private async assertVariants(ids: string[]): Promise<void> {
    const found = await this.prisma.productVariant.count({ where: { id: { in: ids } } });
    if (found !== ids.length) {
      throw rejection(HttpStatus.BAD_REQUEST, 'VARIANT_NOT_FOUND', 'A chosen item does not exist');
    }
  }

  private async people(ids: string[]): Promise<Map<string, { id: string; fullName: string }>> {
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

  private summary(
    row: SummaryRow,
    people: Map<string, { id: string; fullName: string }>,
  ): AdjustmentSummary {
    return {
      id: row.id,
      number: row.number,
      location: row.location,
      reason: row.reason,
      status: row.status,
      note: row.note,
      lineCount: row.items.length,
      netQuantity: row.items.reduce((sum, item) => sum + item.quantity, 0),
      requestedBy: people.get(row.requestedById) ?? null,
      requestedAt: row.requestedAt.toISOString(),
      decidedBy: (row.decidedById && people.get(row.decidedById)) || null,
      decidedAt: row.decidedAt?.toISOString() ?? null,
    };
  }
}
