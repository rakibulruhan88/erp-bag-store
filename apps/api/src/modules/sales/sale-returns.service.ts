import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type AuthUser,
  compareMoney,
  type CreateSaleReturnInput,
  hasPermission,
  isLateReturn,
  lineShares,
  PERMISSIONS,
  returnValue,
  type SaleReturn,
  variantLabel,
} from '@bag-erp/shared';
import { rejection } from '../../common/errors/reject.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { CountersService } from '../catalog/counters.service.js';
import { CustomerLedger } from '../customers/customer-ledger.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { assertAt } from '../inventory/stock-scope.js';
import { SettingsService } from '../settings/settings.service.js';
import { ApprovalsService } from './approvals.service.js';
import { ShiftsService } from './shifts.service.js';
import { returnFingerprint } from './approval-fingerprint.js';

type Tx = Prisma.TransactionClient;

const OPTION = { select: { name: true } } as const;
const PLACE = { select: { id: true, code: true, name: true } } as const;
const REFERENCE = 'sale_return';
const ZERO = new Prisma.Decimal(0);
const money = (value: Prisma.Decimal) => value.toFixed(2);

const notFound = () => rejection(HttpStatus.NOT_FOUND, 'RETURN_NOT_FOUND', 'No such return');

const RETURN_SELECT = {
  id: true,
  number: true,
  locationId: true,
  value: true,
  toAccount: true,
  refund: true,
  refundMethod: true,
  refundRef: true,
  exchange: true,
  late: true,
  reason: true,
  createdById: true,
  approvedById: true,
  createdAt: true,
  location: PLACE,
  customer: { select: { id: true, code: true, name: true } },
  sale: { select: { id: true, number: true, createdAt: true } },
  lines: {
    select: {
      saleLineId: true,
      quantity: true,
      value: true,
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
} satisfies Prisma.SaleReturnSelect;

/**
 * Goods brought back from a sale, at any store. What they are worth is the
 * line's share of what was paid (`lineShares`, `returnValue`), the same sum
 * the screen shows. That worth comes off what the customer owes, is paid back
 * as money, or is kept on an exchange slip that pays for other goods. The
 * goods go back into the store's stock in the same transaction. After the
 * days allowed, a return needs a reason and a manager.
 */
@Injectable()
export class SaleReturnsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly counters: CountersService,
    private readonly inventory: InventoryService,
    private readonly shifts: ShiftsService,
    private readonly approvals: ApprovalsService,
    private readonly customers: CustomerLedger,
    private readonly settings: SettingsService,
  ) {}

  async get(actor: AuthUser, id: string): Promise<SaleReturn> {
    const row = await this.prisma.saleReturn.findUnique({ where: { id }, select: RETURN_SELECT });
    if (!row || !this.canSee(actor, row)) {
      throw notFound();
    }
    return this.present(row);
  }

  /** An exchange slip by its number, for the counter that takes it. */
  async findSlip(actor: AuthUser, number: string): Promise<SaleReturn> {
    const row = await this.prisma.saleReturn.findUnique({
      where: { number: number.trim().toUpperCase() },
      select: RETURN_SELECT,
    });
    if (!row) {
      throw notFound();
    }
    return this.present(row);
  }

  async create(actor: AuthUser, input: CreateSaleReturnInput): Promise<SaleReturn> {
    assertAt(actor, PERMISSIONS.SALE_RETURN, input.locationId);
    const repeated = await this.findByKey(actor, input.idempotencyKey);
    if (repeated) {
      return this.get(actor, repeated);
    }
    const sale = await this.prisma.sale.findUnique({
      where: { id: input.saleId },
      select: { id: true, number: true, createdAt: true, customerId: true },
    });
    if (!sale) {
      throw rejection(HttpStatus.NOT_FOUND, 'SALE_NOT_FOUND', 'No such sale');
    }
    const { returnDays } = await this.settings.salesSettings();
    const late = isLateReturn(sale.createdAt, new Date(), returnDays);
    let approvedById: string | null = null;
    if (late) {
      if (!input.reason) {
        throw rejection(
          HttpStatus.BAD_REQUEST,
          'RETURN_REASON_REQUIRED',
          'A return after the days allowed needs a reason',
        );
      }
      if (!hasPermission(actor, PERMISSIONS.SALE_RETURN_LATE, input.locationId)) {
        if (!input.approval) {
          throw rejection(
            HttpStatus.FORBIDDEN,
            'RETURN_LATE',
            'This sale is past the days allowed; a manager must approve the return',
            [String(returnDays ?? '')],
          );
        }
        approvedById = await this.approvals.approveAction(
          input.locationId,
          input.approval,
          PERMISSIONS.SALE_RETURN_LATE,
          [actor.id],
          {
            actorId: actor.id,
            locationId: input.locationId,
            kind: 'RETURN',
            fingerprint: returnFingerprint(input),
          },
        );
      }
    }

    try {
      const id = await this.prisma.$transaction(
        async (tx) => {
          // An approval given from elsewhere is used up with this return, once.
          await this.approvals.consume(tx, input.approval);
          // One return of a sale at a time, so two counters cannot both take
          // back its last piece.
          const locked = await tx.$queryRaw<Array<{ status: string }>>`
            SELECT status::text FROM sales WHERE id = ${sale.id}::uuid FOR UPDATE`;
          if (locked[0]?.status !== 'POSTED') {
            throw rejection(
              HttpStatus.CONFLICT,
              'SALE_VOIDED',
              'This sale was voided; nothing can be returned from it',
            );
          }
          const lines = await this.valueLines(tx, sale.id, input.lines);
          const value = lines.reduce((sum, line) => sum.plus(line.value), ZERO);
          if (value.isZero()) {
            throw rejection(
              HttpStatus.CONFLICT,
              'RETURN_NO_VALUE',
              'These items were free; nothing is owed back for them',
            );
          }
          const toAccount = new Prisma.Decimal(input.toAccount);
          const refund = input.refund ? new Prisma.Decimal(input.refund.amount) : ZERO;
          const exchange = new Prisma.Decimal(input.exchange);
          if (!toAccount.plus(refund).plus(exchange).equals(value)) {
            throw rejection(
              HttpStatus.BAD_REQUEST,
              'RETURN_SPLIT_MISMATCH',
              'What is paid back, kept and taken off the account must add up to what the goods are worth',
              [money(value)],
            );
          }
          if (toAccount.greaterThan(ZERO)) {
            if (!sale.customerId) {
              throw rejection(
                HttpStatus.BAD_REQUEST,
                'RETURN_NO_CUSTOMER',
                'This sale has no customer, so nothing can come off an account',
              );
            }
            const customer = await this.customers.lock(tx, sale.customerId);
            if (toAccount.greaterThan(customer.balance)) {
              throw rejection(
                HttpStatus.CONFLICT,
                'RETURN_MORE_THAN_OWED',
                'More would come off the account than the customer owes',
                [money(customer.balance)],
              );
            }
          }
          let sessionId: string | null = null;
          if (input.refund?.method === 'CASH') {
            const shift = await this.shifts.openAt(tx, actor, input.locationId);
            const inDrawer = await this.shifts.expectedCashOf(tx, shift.id);
            if (refund.greaterThan(inDrawer)) {
              throw rejection(
                HttpStatus.CONFLICT,
                'NOT_ENOUGH_CASH',
                'The drawer does not hold that much cash',
                [money(inDrawer)],
              );
            }
            sessionId = shift.id;
          }
          const number = `RET-${String(await this.counters.next('sale_return', tx)).padStart(5, '0')}`;
          const created = await tx.saleReturn.create({
            data: {
              number,
              saleId: sale.id,
              locationId: input.locationId,
              sessionId,
              customerId: sale.customerId,
              value,
              toAccount,
              refund,
              refundMethod: input.refund?.method ?? null,
              refundRef: input.refund?.reference ?? null,
              exchange,
              late,
              reason: input.reason,
              approvedById,
              createdById: actor.id,
              idempotencyKey: input.idempotencyKey,
              lines: {
                create: lines.map((line) => ({
                  saleLineId: line.saleLineId,
                  variantId: line.variantId,
                  quantity: line.quantity,
                  value: line.value,
                })),
              },
            },
            select: { id: true },
          });
          await this.inventory.post(tx, {
            kind: 'SALE_RETURN',
            lines: lines.map((line) => ({
              locationId: input.locationId,
              variantId: line.variantId,
              quantity: line.quantity,
            })),
            reference: { type: REFERENCE, id: created.id },
            actorId: actor.id,
          });
          if (sale.customerId && toAccount.greaterThan(ZERO)) {
            await this.customers.post(tx, {
              customerId: sale.customerId,
              kind: 'RETURN',
              amount: toAccount.negated(),
              returnId: created.id,
              locationId: input.locationId,
              actorId: actor.id,
            });
          }
          await this.audit.record(
            {
              action: 'sale.return',
              actorUserId: actor.id,
              entityType: REFERENCE,
              entityId: created.id,
              locationId: input.locationId,
              after: {
                number,
                sale: sale.number,
                value: money(value),
                toAccount: money(toAccount),
                refund: money(refund),
                refundMethod: input.refund?.method ?? null,
                exchange: money(exchange),
                late,
                reason: input.reason,
                approvedBy: approvedById,
                units: lines.reduce((sum, line) => sum + line.quantity, 0),
              },
            },
            tx,
          );
          return created.id;
        },
        { timeout: 30_000 },
      );
      return this.get(actor, id);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const existing = await this.findByKey(actor, input.idempotencyKey);
        if (existing) {
          return this.get(actor, existing);
        }
      }
      throw error;
    }
  }

  /**
   * What is left of each exchange slip, for the sale that spends them; the
   * slips stay locked until that sale is in, so one slip cannot pay twice.
   * A slip made out to a customer pays only for that customer's sale; a
   * walk-in's slip is paid to whoever holds it.
   */
  async lockSlips(
    tx: Tx,
    returnIds: string[],
    customerId: string | null,
  ): Promise<Map<string, Prisma.Decimal>> {
    const left = new Map<string, Prisma.Decimal>();
    for (const returnId of [...returnIds].sort()) {
      const rows = await tx.$queryRaw<Array<{ exchange: string; customer_id: string | null }>>`
        SELECT exchange::text, customer_id::text FROM sale_returns
         WHERE id = ${returnId}::uuid FOR UPDATE`;
      const row = rows[0];
      if (!row) {
        throw rejection(HttpStatus.NOT_FOUND, 'EXCHANGE_SLIP_NOT_FOUND', 'No such exchange slip');
      }
      if (row.customer_id !== null && row.customer_id !== customerId) {
        throw rejection(
          HttpStatus.CONFLICT,
          'EXCHANGE_SLIP_OTHER_CUSTOMER',
          'This slip belongs to another customer; choose that customer for the sale',
        );
      }
      const spent = await tx.salePayment.aggregate({
        where: { returnId, method: 'EXCHANGE', sale: { status: 'POSTED' } },
        _sum: { amount: true },
      });
      left.set(returnId, new Prisma.Decimal(row.exchange).minus(spent._sum.amount ?? ZERO));
    }
    return left;
  }

  /** Each line to bring back, with what it is worth; refuses more than was sold. */
  private async valueLines(
    tx: Tx,
    saleId: string,
    wanted: CreateSaleReturnInput['lines'],
  ): Promise<
    Array<{ saleLineId: string; variantId: string; quantity: number; value: Prisma.Decimal }>
  > {
    const [sale, before] = await Promise.all([
      tx.sale.findUniqueOrThrow({
        where: { id: saleId },
        select: {
          total: true,
          lines: {
            select: {
              id: true,
              variantId: true,
              quantity: true,
              total: true,
              variant: { select: { sku: true } },
            },
            orderBy: { id: 'asc' },
          },
        },
      }),
      tx.saleReturnLine.groupBy({
        by: ['saleLineId'],
        where: { saleLine: { saleId } },
        _sum: { quantity: true, value: true },
      }),
    ]);
    const shares = lineShares(
      sale.lines.map((line) => money(line.total)),
      money(sale.total),
    );
    const tooMany: string[] = [];
    const valued = wanted.map((want) => {
      const index = sale.lines.findIndex((line) => line.id === want.saleLineId);
      const line = sale.lines[index];
      if (!line) {
        throw rejection(
          HttpStatus.BAD_REQUEST,
          'RETURN_LINE_NOT_IN_SALE',
          'An item to return is not in this sale',
        );
      }
      const earlier = before.find((row) => row.saleLineId === line.id);
      const back = {
        quantity: earlier?._sum.quantity ?? 0,
        value: money(earlier?._sum.value ?? ZERO),
      };
      if (want.quantity > line.quantity - back.quantity) {
        tooMany.push(line.variant.sku);
      }
      return {
        saleLineId: line.id,
        variantId: line.variantId,
        quantity: want.quantity,
        value: new Prisma.Decimal(
          returnValue(shares[index] ?? '0.00', line.quantity, back, want.quantity),
        ),
      };
    });
    if (tooMany.length > 0) {
      throw rejection(
        HttpStatus.CONFLICT,
        'RETURN_MORE_THAN_SOLD',
        'More would come back than was sold, counting earlier returns',
        tooMany,
      );
    }
    return valued;
  }

  private canSee(actor: AuthUser, row: { createdById: string; locationId: string }): boolean {
    return (
      row.createdById === actor.id ||
      hasPermission(actor, PERMISSIONS.SALE_VIEW, row.locationId) ||
      hasPermission(actor, PERMISSIONS.SALE_RETURN, row.locationId)
    );
  }

  private async findByKey(actor: AuthUser, key: string): Promise<string | null> {
    const row = await this.prisma.saleReturn.findUnique({
      where: { createdById_idempotencyKey: { createdById: actor.id, idempotencyKey: key } },
      select: { id: true },
    });
    return row?.id ?? null;
  }

  private async present(
    row: Prisma.SaleReturnGetPayload<{ select: typeof RETURN_SELECT }>,
  ): Promise<SaleReturn> {
    const [spent, people] = await Promise.all([
      this.prisma.salePayment.aggregate({
        where: { returnId: row.id, method: 'EXCHANGE', sale: { status: 'POSTED' } },
        _sum: { amount: true },
      }),
      this.prisma.user.findMany({
        where: { id: { in: [row.createdById, ...(row.approvedById ? [row.approvedById] : [])] } },
        select: { id: true, fullName: true },
      }),
    ]);
    const person = (id: string | null) => people.find((user) => user.id === id) ?? null;
    const left = row.exchange.minus(spent._sum.amount ?? ZERO);
    return {
      id: row.id,
      number: row.number,
      sale: {
        id: row.sale.id,
        number: row.sale.number,
        createdAt: row.sale.createdAt.toISOString(),
      },
      location: row.location,
      customer: row.customer,
      lines: row.lines.map((line) => ({
        saleLineId: line.saleLineId,
        productName: line.variant.product.name,
        variantLabel: variantLabel(line.variant),
        sku: line.variant.sku,
        quantity: line.quantity,
        value: money(line.value),
      })),
      value: money(row.value),
      toAccount: money(row.toAccount),
      refund:
        row.refundMethod && row.refundMethod !== 'CREDIT' && row.refundMethod !== 'EXCHANGE'
          ? { method: row.refundMethod, amount: money(row.refund), reference: row.refundRef }
          : null,
      exchange: money(row.exchange),
      exchangeLeft: compareMoney(money(left), '0') > 0 ? money(left) : '0.00',
      late: row.late,
      reason: row.reason,
      createdBy: person(row.createdById),
      approvedBy: person(row.approvedById),
      createdAt: row.createdAt.toISOString(),
    };
  }
}
