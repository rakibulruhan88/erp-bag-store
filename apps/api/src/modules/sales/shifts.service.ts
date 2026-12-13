import { HttpStatus, Injectable } from '@nestjs/common';
import {
  hasPermission,
  PERMISSIONS,
  SALE_PAYMENT_METHODS,
  type AuthUser,
  type CashMovementInput,
  type CloseShiftInput,
  type OpenShiftInput,
  type Shift,
  SELLING_LOCATION_TYPES,
} from '@bag-erp/shared';
import { rejection } from '../../common/errors/reject.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { CountersService } from '../catalog/counters.service.js';
import { assertAt } from '../inventory/stock-scope.js';

type Tx = Prisma.TransactionClient;
const PLACE = { select: { id: true, code: true, name: true } } as const;
const ZERO = new Prisma.Decimal(0);
const money = (value: Prisma.Decimal) => value.toFixed(2);

const notFound = () => rejection(HttpStatus.NOT_FOUND, 'SHIFT_NOT_FOUND', 'No such shift');

/**
 * A person's time at a store's counter. It opens with the cash counted into
 * the drawer and closes with the cash counted out; the difference from what
 * the drawer should hold is kept on the shift for the owner to see.
 */
@Injectable()
export class ShiftsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly counters: CountersService,
  ) {}

  /** This user's open shift, wherever it is. */
  async current(actor: AuthUser): Promise<Shift | null> {
    const row = await this.prisma.registerSession.findFirst({
      where: { openedById: actor.id, status: 'OPEN' },
      select: { id: true },
    });
    return row ? this.read(row.id) : null;
  }

  async get(actor: AuthUser, id: string): Promise<Shift> {
    const row = await this.prisma.registerSession.findUnique({
      where: { id },
      select: { locationId: true, openedById: true },
    });
    if (
      !row ||
      (row.openedById !== actor.id && !hasPermission(actor, PERMISSIONS.SALE_VIEW, row.locationId))
    ) {
      throw notFound();
    }
    return this.read(id);
  }

  async open(actor: AuthUser, input: OpenShiftInput): Promise<Shift> {
    assertAt(actor, PERMISSIONS.SALE_CREATE, input.locationId);
    const location = await this.prisma.location.findUnique({
      where: { id: input.locationId },
      select: { type: true, isActive: true },
    });
    const sells = SELLING_LOCATION_TYPES.some((type) => type === location?.type);
    if (!location?.isActive || !sells) {
      throw rejection(
        HttpStatus.BAD_REQUEST,
        'NOT_A_STORE',
        'Sales are made at a store or the warehouse',
      );
    }
    try {
      const id = await this.prisma.$transaction(async (tx) => {
        const number = `SH-${String(await this.counters.next('register_session', tx)).padStart(5, '0')}`;
        const created = await tx.registerSession.create({
          data: {
            number,
            locationId: input.locationId,
            openedById: actor.id,
            openingCash: new Prisma.Decimal(input.openingCash),
          },
          select: { id: true },
        });
        await this.record(tx, actor, 'shift.open', created.id, input.locationId, {
          number,
          openingCash: input.openingCash,
        });
        return created.id;
      });
      return this.read(id);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw rejection(HttpStatus.CONFLICT, 'SHIFT_ALREADY_OPEN', 'You already have a shift open');
      }
      throw error;
    }
  }

  async moveCash(actor: AuthUser, id: string, input: CashMovementInput): Promise<Shift> {
    await this.prisma.$transaction(async (tx) => {
      const shift = await this.lockOwn(tx, actor, id);
      if (input.kind === 'OUT') {
        const expected = await this.expectedCash(tx, id, shift.openingCash);
        if (new Prisma.Decimal(input.amount).greaterThan(expected)) {
          throw rejection(
            HttpStatus.CONFLICT,
            'NOT_ENOUGH_CASH',
            'The drawer should not hold that much cash',
            [expected.toFixed(2)],
          );
        }
      }
      await tx.registerCashMovement.create({
        data: {
          sessionId: id,
          kind: input.kind,
          amount: new Prisma.Decimal(input.amount),
          reason: input.reason,
          createdById: actor.id,
        },
      });
      await this.record(tx, actor, 'shift.cash_move', id, shift.locationId, {
        kind: input.kind,
        amount: input.amount,
        reason: input.reason,
      });
    });
    return this.read(id);
  }

  async close(actor: AuthUser, id: string, input: CloseShiftInput): Promise<Shift> {
    await this.prisma.$transaction(async (tx) => {
      const shift = await this.lockOwn(tx, actor, id);
      const expected = await this.expectedCash(tx, id, shift.openingCash);
      const counted = new Prisma.Decimal(input.countedCash);
      await tx.registerSession.update({
        where: { id },
        data: {
          status: 'CLOSED',
          closedById: actor.id,
          closedAt: new Date(),
          expectedCash: expected,
          countedCash: counted,
          closeNote: input.note,
        },
      });
      await this.record(tx, actor, 'shift.close', id, shift.locationId, {
        expectedCash: money(expected),
        countedCash: input.countedCash,
        difference: money(counted.minus(expected)),
      });
    });
    return this.read(id);
  }

  /** The open shift this user may sell in at a location. */
  async openAt(
    tx: Tx,
    actor: AuthUser,
    locationId: string,
  ): Promise<{ id: string; number: string }> {
    // Shared lock: closing (which locks it for update) waits until this sale
    // is in, so the drawer count at closing includes its cash.
    const rows = await tx.$queryRaw<Array<{ id: string; number: string }>>`
      SELECT id::text, number FROM register_sessions
      WHERE opened_by_id = ${actor.id}::uuid AND location_id = ${locationId}::uuid
        AND status = 'OPEN'
      FOR SHARE`;
    const shift = rows[0];
    if (!shift) {
      throw rejection(
        HttpStatus.CONFLICT,
        'NO_OPEN_SHIFT',
        'Open a shift at this store before selling',
      );
    }
    return shift;
  }

  /** Locks the user's own open shift for the rest of the transaction. */
  private async lockOwn(tx: Tx, actor: AuthUser, id: string) {
    const rows = await tx.$queryRaw<
      Array<{ status: string; location_id: string; opened_by_id: string; opening_cash: string }>
    >`
      SELECT status::text, location_id::text, opened_by_id::text, opening_cash::text
      FROM register_sessions WHERE id = ${id}::uuid FOR UPDATE`;
    const row = rows[0];
    if (!row || row.opened_by_id !== actor.id) {
      throw notFound();
    }
    if (row.status !== 'OPEN') {
      throw rejection(HttpStatus.CONFLICT, 'SHIFT_CLOSED', 'This shift is already closed');
    }
    return { locationId: row.location_id, openingCash: new Prisma.Decimal(row.opening_cash) };
  }

  /** The cash a shift's drawer should hold now; call it with the shift locked. */
  async expectedCashOf(tx: Tx, id: string): Promise<Prisma.Decimal> {
    const row = await tx.registerSession.findUniqueOrThrow({
      where: { id },
      select: { openingCash: true },
    });
    return this.expectedCash(tx, id, row.openingCash);
  }

  /**
   * Opening cash, plus cash taken in sales and from customers paying what
   * they owe, plus cash put in, less cash taken out and paid back for returns.
   * Voided sales and payments no longer count.
   */
  private async expectedCash(tx: Tx, id: string, openingCash: Prisma.Decimal) {
    const [cashSales, collected, refunded, moves] = await Promise.all([
      tx.salePayment.aggregate({
        where: { method: 'CASH', sale: { sessionId: id, status: 'POSTED' } },
        _sum: { amount: true },
      }),
      tx.customerPayment.aggregate({
        where: { sessionId: id, method: 'CASH', void: null },
        _sum: { amount: true },
      }),
      tx.saleReturn.aggregate({
        where: { sessionId: id, refundMethod: 'CASH' },
        _sum: { refund: true },
      }),
      tx.registerCashMovement.groupBy({
        by: ['kind'],
        where: { sessionId: id },
        _sum: { amount: true },
      }),
    ]);
    const moved = (kind: 'IN' | 'OUT') =>
      moves.find((row) => row.kind === kind)?._sum.amount ?? ZERO;
    return openingCash
      .plus(cashSales._sum.amount ?? ZERO)
      .plus(collected._sum.amount ?? ZERO)
      .minus(refunded._sum.refund ?? ZERO)
      .plus(moved('IN'))
      .minus(moved('OUT'));
  }

  async read(id: string): Promise<Shift> {
    const row = await this.prisma.registerSession.findUniqueOrThrow({
      where: { id },
      select: {
        id: true,
        number: true,
        status: true,
        openedById: true,
        openedAt: true,
        openingCash: true,
        closedById: true,
        closedAt: true,
        expectedCash: true,
        countedCash: true,
        closeNote: true,
        location: PLACE,
        movements: {
          select: {
            id: true,
            kind: true,
            amount: true,
            reason: true,
            createdAt: true,
            createdById: true,
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    const [sales, byMethod, collected, refunded] = await Promise.all([
      this.prisma.sale.aggregate({
        where: { sessionId: id, status: 'POSTED' },
        _count: { _all: true },
        _sum: { total: true },
      }),
      this.prisma.salePayment.groupBy({
        by: ['method'],
        where: { sale: { sessionId: id, status: 'POSTED' } },
        _sum: { amount: true },
      }),
      this.prisma.customerPayment.aggregate({
        where: { sessionId: id, method: 'CASH', void: null },
        _sum: { amount: true },
      }),
      this.prisma.saleReturn.aggregate({
        where: { sessionId: id, refundMethod: 'CASH' },
        _sum: { refund: true },
      }),
    ]);
    const collectedCash = collected._sum.amount ?? ZERO;
    const refundedCash = refunded._sum.refund ?? ZERO;
    const people = await this.people([
      row.openedById,
      ...(row.closedById ? [row.closedById] : []),
      ...row.movements.map((move) => move.createdById),
    ]);
    const sum = (kind: 'IN' | 'OUT') =>
      row.movements
        .filter((move) => move.kind === kind)
        .reduce((total, move) => total.plus(move.amount), ZERO);
    const cashSales = byMethod.find((entry) => entry.method === 'CASH')?._sum.amount ?? ZERO;
    const expected =
      row.expectedCash ??
      row.openingCash
        .plus(cashSales)
        .plus(collectedCash)
        .minus(refundedCash)
        .plus(sum('IN'))
        .minus(sum('OUT'));
    return {
      id: row.id,
      number: row.number,
      location: row.location,
      status: row.status,
      openedBy: people.get(row.openedById) ?? null,
      openedAt: row.openedAt.toISOString(),
      openingCash: money(row.openingCash),
      sales: {
        count: sales._count._all,
        total: money(sales._sum.total ?? ZERO),
        byMethod: SALE_PAYMENT_METHODS.flatMap((method) => {
          const amount = byMethod.find((entry) => entry.method === method)?._sum.amount;
          return amount ? [{ method, amount: money(amount) }] : [];
        }),
      },
      collected: money(collectedCash),
      refunded: money(refundedCash),
      cashIn: money(sum('IN')),
      cashOut: money(sum('OUT')),
      expectedCash: money(expected),
      movements: row.movements.map((move) => ({
        id: move.id,
        kind: move.kind,
        amount: money(move.amount),
        reason: move.reason,
        at: move.createdAt.toISOString(),
        by: people.get(move.createdById) ?? null,
      })),
      closedBy: (row.closedById && people.get(row.closedById)) || null,
      closedAt: row.closedAt?.toISOString() ?? null,
      countedCash: row.countedCash ? money(row.countedCash) : null,
      difference:
        row.countedCash && row.expectedCash ? money(row.countedCash.minus(row.expectedCash)) : null,
      closeNote: row.closeNote,
    };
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
        entityType: 'register_session',
        entityId: id,
        locationId,
        after,
      },
      tx,
    );
  }

  private async people(ids: string[]) {
    const rows = await this.prisma.user.findMany({
      where: { id: { in: [...new Set(ids)] } },
      select: { id: true, fullName: true },
    });
    return new Map(rows.map((row) => [row.id, row]));
  }
}
