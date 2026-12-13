import { Injectable } from '@nestjs/common';
import {
  type AuthUser,
  type DayFigures,
  type DaySummary,
  type DaySummaryQuery,
  hasGlobalPermission,
  locationsWithPermission,
  MONEY_METHODS,
  PERMISSIONS,
  SALE_PAYMENT_METHODS,
  SELLING_LOCATION_TYPES,
} from '@bag-erp/shared';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { ShiftsService } from './shifts.service.js';

/** The shop's own day. */
const DAY_ZONE = '+06:00';
const ZERO = new Prisma.Decimal(0);
const money = (value: Prisma.Decimal) => value.toFixed(2);

interface SaleRow {
  locationId: string;
  total: Prisma.Decimal;
  lineDiscount: Prisma.Decimal;
  billDiscount: Prisma.Decimal;
  promoDiscount: Prisma.Decimal;
  payments: Array<{ method: (typeof SALE_PAYMENT_METHODS)[number]; amount: Prisma.Decimal }>;
  lines: Array<{ quantity: number; unitCost: Prisma.Decimal | null }>;
}

interface CollectionRow {
  locationId: string;
  method: string;
  amount: Prisma.Decimal;
}

interface ReturnRow {
  locationId: string;
  value: Prisma.Decimal;
  refund: Prisma.Decimal;
  refundMethod: string | null;
  lines: Array<{ quantity: number; saleLine: { unitCost: Prisma.Decimal | null } }>;
}

/**
 * One day at the stores, for the owner: what each store sold, how it was
 * paid, and every drawer counted that day, with those off by more than the
 * alert amount marked.
 */
@Injectable()
export class DaySummaryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly shifts: ShiftsService,
  ) {}

  async summary(actor: AuthUser, query: DaySummaryQuery): Promise<DaySummary> {
    const start = new Date(`${query.date}T00:00:00${DAY_ZONE}`);
    const end = new Date(start.getTime() + 24 * 60 * 60_000);
    const places = locationsWithPermission(actor, PERMISSIONS.SALE_VIEW);
    const stores = await this.prisma.location.findMany({
      where: {
        type: { in: [...SELLING_LOCATION_TYPES] },
        ...(places === 'all' ? {} : { id: { in: places } }),
        ...(query.locationId ? { id: query.locationId } : {}),
      },
      select: { id: true, code: true, name: true },
      orderBy: { code: 'asc' },
    });
    const ids = stores.map((store) => store.id);
    const [sales, collections, returns, shiftRows, rules] = await Promise.all([
      this.prisma.sale.findMany({
        where: { locationId: { in: ids }, status: 'POSTED', createdAt: { gte: start, lt: end } },
        select: {
          locationId: true,
          total: true,
          lineDiscount: true,
          billDiscount: true,
          promoDiscount: true,
          payments: { select: { method: true, amount: true } },
          lines: { select: { quantity: true, unitCost: true } },
        },
      }),
      this.prisma.customerPayment.findMany({
        where: { locationId: { in: ids }, createdAt: { gte: start, lt: end }, void: null },
        select: { locationId: true, method: true, amount: true },
      }),
      this.prisma.saleReturn.findMany({
        where: { locationId: { in: ids }, createdAt: { gte: start, lt: end } },
        select: {
          locationId: true,
          value: true,
          refund: true,
          refundMethod: true,
          lines: { select: { quantity: true, saleLine: { select: { unitCost: true } } } },
        },
      }),
      this.prisma.registerSession.findMany({
        where: { locationId: { in: ids }, openedAt: { gte: start, lt: end } },
        select: { id: true, locationId: true },
        orderBy: { openedAt: 'asc' },
      }),
      this.settings.salesSettings(),
    ]);
    const seesCost = hasGlobalPermission(actor, PERMISSIONS.COST_VIEW);
    const alert = rules.cashAlert === null ? null : new Prisma.Decimal(rules.cashAlert);
    const shifts = await Promise.all(shiftRows.map((row) => this.shifts.read(row.id)));

    return {
      date: query.date,
      cashAlert: rules.cashAlert,
      totals: this.figures(sales, collections, returns, seesCost),
      stores: stores.map((store) => ({
        location: store,
        ...this.figures(
          sales.filter((sale) => sale.locationId === store.id),
          collections.filter((row) => row.locationId === store.id),
          returns.filter((row) => row.locationId === store.id),
          seesCost,
        ),
        shifts: shifts
          .filter((shift) => shift.location.id === store.id)
          .map((shift) => ({
            id: shift.id,
            number: shift.number,
            openedBy: shift.openedBy,
            openedAt: shift.openedAt,
            closedAt: shift.closedAt,
            expectedCash: shift.expectedCash,
            countedCash: shift.countedCash,
            difference: shift.difference,
            flagged:
              alert !== null &&
              shift.difference !== null &&
              new Prisma.Decimal(shift.difference).abs().greaterThan(alert),
          })),
      })),
    };
  }

  private figures(
    sales: SaleRow[],
    collections: CollectionRow[],
    returns: ReturnRow[],
    seesCost: boolean,
  ): DayFigures {
    const sum = (pick: (sale: SaleRow) => Prisma.Decimal) =>
      sales.reduce((total, sale) => total.plus(pick(sale)), ZERO);
    const total = sum((sale) => sale.total);
    const costKnown = sales.every((sale) => sale.lines.every((line) => line.unitCost !== null));
    const cost = sales.reduce(
      (all, sale) =>
        all.plus(
          sale.lines.reduce(
            (lines, line) => lines.plus((line.unitCost ?? ZERO).times(line.quantity)),
            ZERO,
          ),
        ),
      ZERO,
    );
    // Goods brought back give up their profit on the day they come back.
    const returnedValue = returns.reduce((all, row) => all.plus(row.value), ZERO);
    const returnedLines = returns.flatMap((row) => row.lines);
    const returnedCostKnown = returnedLines.every((line) => line.saleLine.unitCost !== null);
    const returnedCost = returnedLines.reduce(
      (all, line) => all.plus((line.saleLine.unitCost ?? ZERO).times(line.quantity)),
      ZERO,
    );
    const profit = total.minus(cost).minus(returnedValue.minus(returnedCost));
    return {
      count: sales.length,
      total: money(total),
      discount: money(
        sum((sale) => sale.lineDiscount.plus(sale.billDiscount).plus(sale.promoDiscount)),
      ),
      byMethod: SALE_PAYMENT_METHODS.flatMap((method) => {
        const amount = sales.reduce(
          (all, sale) =>
            all.plus(
              sale.payments
                .filter((payment) => payment.method === method)
                .reduce((paid, payment) => paid.plus(payment.amount), ZERO),
            ),
          ZERO,
        );
        return amount.isZero() ? [] : [{ method, amount: money(amount) }];
      }),
      collected: MONEY_METHODS.flatMap((method) => {
        const amount = collections
          .filter((row) => row.method === method)
          .reduce((all, row) => all.plus(row.amount), ZERO);
        return amount.isZero() ? [] : [{ method, amount: money(amount) }];
      }),
      returns: { count: returns.length, value: money(returnedValue) },
      refunded: MONEY_METHODS.flatMap((method) => {
        const amount = returns
          .filter((row) => row.refundMethod === method)
          .reduce((all, row) => all.plus(row.refund), ZERO);
        return amount.isZero() ? [] : [{ method, amount: money(amount) }];
      }),
      ...(seesCost ? { profit: costKnown && returnedCostKnown ? money(profit) : null } : {}),
    };
  }
}
