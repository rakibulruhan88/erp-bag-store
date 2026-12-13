import { HttpStatus, Injectable } from '@nestjs/common';
import {
  addDays,
  type AuthUser,
  type CashFigures,
  type CashReport,
  hasGlobalPermission,
  locationsWithPermission,
  type Permission,
  PERMISSIONS,
  previousPeriod,
  type PurchaseReport,
  type RankedRow,
  type ReportFigures,
  type ReportQuery,
  type SalesReport,
  SELLING_LOCATION_TYPES,
  type StockReport,
} from '@bag-erp/shared';
import { rejection } from '../../common/errors/reject.js';
import { sheetBuffer, type OutCell } from '../../common/spreadsheet/write-sheet.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { ShiftsService } from '../sales/shifts.service.js';
import { TransfersService } from '../transfers/transfers.service.js';

const ZERO = new Prisma.Decimal(0);
const money = (value: Prisma.Decimal | null | undefined) => (value ?? ZERO).toFixed(2);
/** The shop's own day. */
const DAY_ZONE = '+06:00';
const SHOP_TZ = 'Asia/Dhaka';

const startOf = (date: string) => new Date(`${date}T00:00:00${DAY_ZONE}`);
const endOf = (date: string) => startOf(addDays(date, 1));

interface Window {
  start: Date;
  end: Date;
  ids: string[];
}

/**
 * Reports read the sales tables and never write. A reader sees the locations
 * where they hold `sale.view`; profit and losses on cost only with `cost.view`.
 * Every figure counts POSTED sales only, in the shop's calendar (UTC+6).
 */
@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly transfers: TransfersService,
    private readonly shifts: ShiftsService,
  ) {}

  async sales(actor: AuthUser, query: ReportQuery): Promise<SalesReport> {
    const locations = await this.locationsFor(actor, query.locationId);
    const ids = locations.map((place) => place.id);
    const seesCost = hasGlobalPermission(actor, PERMISSIONS.COST_VIEW);
    const previous = previousPeriod(query.from, query.to);
    const now: Window = { start: startOf(query.from), end: endOf(query.to), ids };
    const before: Window = { start: startOf(previous.from), end: endOf(previous.to), ids };

    const [figures, previousFigures, days, priorDays, byLocation, byMethod] = await Promise.all([
      this.figures(now, seesCost),
      this.figures(before, seesCost),
      this.daily(now),
      this.daily(before),
      this.ranked(now, 'location', seesCost),
      this.methods(now),
    ]);
    const [byCategory, topProducts, slowProducts, bySeller, belowCost] = await Promise.all([
      this.ranked(now, 'category', seesCost),
      this.ranked(now, 'product', seesCost, 10),
      this.slow(now),
      this.ranked(now, 'seller', seesCost),
      seesCost ? this.belowCost(now) : Promise.resolve(undefined),
    ]);

    const length = Math.round((now.end.getTime() - now.start.getTime()) / 86_400_000);
    return {
      from: query.from,
      to: query.to,
      previous,
      locations,
      figures,
      previousFigures,
      days: Array.from({ length }, (_, index) => {
        const date = addDays(query.from, index);
        const prior = addDays(previous.from, index);
        const day = days.get(date);
        return {
          date,
          sales: money(day?.sales),
          count: day?.count ?? 0,
          previous: money(priorDays.get(prior)?.sales),
        };
      }),
      byLocation,
      byMethod,
      byCategory,
      topProducts,
      slowProducts,
      bySeller,
      ...(belowCost ? { belowCost } : {}),
    };
  }

  /** The sales report as an Excel workbook: totals, days, stores, products, sellers. */
  async salesWorkbook(
    actor: AuthUser,
    query: ReportQuery,
  ): Promise<{ file: Buffer; fileName: string }> {
    const report = await this.sales(actor, query);
    const seesCost = hasGlobalPermission(actor, PERMISSIONS.COST_VIEW);
    const num = (value: string) => Number(value);
    const rankedRows = (rows: RankedRow[]): OutCell[][] =>
      rows.map((row) => [
        row.name,
        row.code,
        num(row.sales),
        row.units,
        row.count,
        ...(seesCost ? [row.profit == null ? null : num(row.profit)] : []),
      ]);
    const rankedColumns = (first: string) => [
      { title: first, width: 32 },
      { title: 'Code', width: 14 },
      { title: 'Sales (BDT)', width: 14 },
      { title: 'Pieces', width: 10 },
      { title: 'Sales', width: 10 },
      ...(seesCost ? [{ title: 'Profit (BDT)', width: 14 }] : []),
    ];
    const asRows = (columns: Array<{ title: string }>, rows: OutCell[][]) => [
      columns.map((column) => ({ value: column.title, fontWeight: 'bold' as const })),
      ...rows.map((row) =>
        row.map((cell) =>
          cell === null
            ? null
            : typeof cell === 'number'
              ? { value: cell, type: Number }
              : { value: cell, type: String },
        ),
      ),
    ];
    const f = report.figures;
    const summary: OutCell[][] = [
      ['From', report.from],
      ['To', report.to],
      ['Locations', report.locations.map((place) => place.name).join(', ')],
      ['Sales (BDT)', num(f.sales)],
      ['Number of sales', f.count],
      ['Pieces sold', f.units],
      ['Discounts (BDT)', num(f.discount)],
      ['Returns (BDT)', num(f.returns)],
      ['Net sales (BDT)', num(f.net)],
      ['Sold on credit (BDT)', num(f.credit)],
      ...(seesCost ? [['Profit (BDT)', f.profit == null ? null : num(f.profit)]] : []),
      ['Previous period', `${report.previous.from} to ${report.previous.to}`],
      ['Previous sales (BDT)', num(report.previousFigures.sales)],
    ];
    const dayColumns = [
      { title: 'Date', width: 12 },
      { title: 'Sales (BDT)', width: 14 },
      { title: 'Number of sales', width: 16 },
      { title: 'Same day before (BDT)', width: 22 },
    ];
    const file = await sheetBuffer(
      'Summary',
      [
        { title: 'Figure', width: 24 },
        { title: 'Value', width: 40 },
      ],
      summary,
      [
        {
          sheet: 'By day',
          data: asRows(
            dayColumns,
            report.days.map((day) => [day.date, num(day.sales), day.count, num(day.previous)]),
          ),
          widths: dayColumns.map((column) => column.width),
        },
        ...(
          [
            ['By location', 'Location', report.byLocation],
            ['By category', 'Category', report.byCategory],
            ['Best sellers', 'Product', report.topProducts],
            ['By seller', 'Seller', report.bySeller],
          ] as const
        ).map(([sheet, first, rows]) => {
          const columns = rankedColumns(first);
          return {
            sheet,
            data: asRows(columns, rankedRows([...rows])),
            widths: columns.map((column) => column.width),
          };
        }),
      ],
    );
    const fileName = `sales-${report.from}-to-${report.to}.xlsx`;
    await this.transfers.record({
      kind: 'SALES_REPORT',
      fileName,
      rows: report.days.length,
      userId: actor.id,
      locationId: query.locationId ?? null,
    });
    return { file, fileName };
  }

  /**
   * What is on hand now, what moved in the period and why, transfers sent,
   * received and on the way, and what has dropped to its low-stock level.
   */
  async stock(actor: AuthUser, query: ReportQuery): Promise<StockReport> {
    const locations = await this.locationsFor(actor, query.locationId, PERMISSIONS.STOCK_VIEW, [
      'WAREHOUSE',
      'FACTORY',
      'STORE',
    ]);
    const ids = locations.map((place) => place.id);
    const seesCost = hasGlobalPermission(actor, PERMISSIONS.COST_VIEW);
    const start = startOf(query.from);
    const end = endOf(query.to);
    const byPlace = new Map(locations.map((place) => [place.id, place]));

    const [onHand, moves, daily, sent, received, transit, short, low] = await Promise.all([
      this.prisma.$queryRaw<
        Array<{
          location_id: string;
          units: number;
          cost: Prisma.Decimal | null;
          retail: Prisma.Decimal | null;
        }>
      >`
        SELECT sl.location_id::text, sum(sl.qty_on_hand)::int AS units,
          sum(sl.qty_on_hand * v.avg_cost) AS cost, sum(sl.qty_on_hand * v.retail_price) AS retail
        FROM stock_levels sl JOIN product_variants v ON v.id = sl.variant_id
        WHERE sl.location_id = ANY(${ids}::uuid[]) AND sl.qty_on_hand > 0
        GROUP BY sl.location_id`,
      this.prisma.$queryRaw<
        Array<{ kind: StockReport['movements'][number]['kind']; in: number; out: number }>
      >`
        SELECT kind::text AS kind,
          coalesce(sum(quantity) FILTER (WHERE quantity > 0), 0)::int AS in,
          coalesce(-sum(quantity) FILTER (WHERE quantity < 0), 0)::int AS out
        FROM stock_movements
        WHERE location_id = ANY(${ids}::uuid[]) AND created_at >= ${start} AND created_at < ${end}
        GROUP BY kind ORDER BY kind`,
      this.prisma.$queryRaw<Array<{ day: string; in: number; out: number }>>`
        SELECT to_char(created_at AT TIME ZONE ${SHOP_TZ}, 'YYYY-MM-DD') AS day,
          coalesce(sum(quantity) FILTER (WHERE quantity > 0), 0)::int AS in,
          coalesce(-sum(quantity) FILTER (WHERE quantity < 0), 0)::int AS out
        FROM stock_movements
        WHERE location_id = ANY(${ids}::uuid[]) AND created_at >= ${start} AND created_at < ${end}
        GROUP BY 1`,
      this.prisma.$queryRaw<Array<{ count: number; units: number | null }>>`
        SELECT count(DISTINCT t.id)::int AS count, sum(l.dispatched)::int AS units
        FROM stock_transfers t JOIN stock_transfer_lines l ON l.transfer_id = t.id
        WHERE t.from_location_id = ANY(${ids}::uuid[])
          AND t.dispatched_at >= ${start} AND t.dispatched_at < ${end}`,
      this.prisma.stockTransfer.count({
        where: { toLocationId: { in: ids }, receivedAt: { gte: start, lt: end } },
      }),
      this.prisma.$queryRaw<Array<{ count: number; units: number | null }>>`
        SELECT count(DISTINCT t.id)::int AS count, sum(l.dispatched)::int AS units
        FROM stock_transfers t JOIN stock_transfer_lines l ON l.transfer_id = t.id
        WHERE t.status = 'DISPATCHED'
          AND (t.from_location_id = ANY(${ids}::uuid[]) OR t.to_location_id = ANY(${ids}::uuid[]))`,
      this.prisma.stockTransfer.count({
        where: {
          toLocationId: { in: ids },
          receivedAt: { gte: start, lt: end },
          discrepancy: { not: 'NONE' },
        },
      }),
      this.prisma.$queryRaw<
        Array<{
          variant_id: string;
          product_id: string;
          name: string;
          sku: string;
          location_id: string;
          on_hand: number;
          reorder_level: number;
          total: bigint;
        }>
      >`
        SELECT v.id::text AS variant_id, p.id::text AS product_id, p.name, v.sku,
          sl.location_id::text, sl.qty_on_hand AS on_hand, sl.reorder_level,
          count(*) OVER () AS total
        FROM stock_levels sl
        JOIN product_variants v ON v.id = sl.variant_id
        JOIN products p ON p.id = v.product_id
        WHERE sl.location_id = ANY(${ids}::uuid[]) AND sl.reorder_level IS NOT NULL
          AND sl.qty_on_hand <= sl.reorder_level AND v.is_active AND p.is_active
        ORDER BY sl.qty_on_hand - sl.reorder_level, p.name
        LIMIT 50`,
    ]);
    const levels = new Map(onHand.map((row) => [row.location_id, row]));
    const days = new Map(daily.map((row) => [row.day, row]));
    const length = Math.round((end.getTime() - start.getTime()) / 86_400_000);
    return {
      from: query.from,
      to: query.to,
      locations,
      byLocation: locations.map((place) => {
        const row = levels.get(place.id);
        return {
          location: place,
          units: row?.units ?? 0,
          ...(seesCost ? { costValue: money(row?.cost) } : {}),
          retailValue: money(row?.retail),
        };
      }),
      movements: moves,
      days: Array.from({ length }, (_, index) => {
        const date = addDays(query.from, index);
        return { date, in: days.get(date)?.in ?? 0, out: days.get(date)?.out ?? 0 };
      }),
      transfers: {
        sent: sent[0]?.count ?? 0,
        sentUnits: sent[0]?.units ?? 0,
        received,
        inTransit: transit[0]?.count ?? 0,
        inTransitUnits: transit[0]?.units ?? 0,
        short,
      },
      lowStock: low.flatMap((row) => {
        const place = byPlace.get(row.location_id);
        return place
          ? [
              {
                variantId: row.variant_id,
                productId: row.product_id,
                name: row.name,
                sku: row.sku,
                location: place,
                onHand: row.on_hand,
                reorderLevel: row.reorder_level,
              },
            ]
          : [];
      }),
      lowStockCount: Number(low[0]?.total ?? 0),
    };
  }

  /**
   * Bills received, goods sent back and payments made in the period, against
   * the period before; what is owed to each supplier now and what is overdue.
   * Purchases belong to the whole business: this needs cost access.
   */
  async purchases(query: ReportQuery): Promise<PurchaseReport> {
    const previous = previousPeriod(query.from, query.to);
    const now = {
      start: startOf(query.from),
      end: endOf(query.to),
      from: query.from,
      to: query.to,
    };
    const before = {
      start: startOf(previous.from),
      end: endOf(previous.to),
      from: previous.from,
      to: previous.to,
    };
    const figures = async (window: typeof now) => {
      const [row] = await this.prisma.$queryRaw<
        Array<{
          received: Prisma.Decimal | null;
          count: number;
          returned: Prisma.Decimal | null;
          paid: Prisma.Decimal | null;
        }>
      >`
        SELECT
          (SELECT sum(total) FROM goods_receipts WHERE status = 'POSTED'
            AND received_at >= ${window.start} AND received_at < ${window.end}) AS received,
          (SELECT count(*)::int FROM goods_receipts WHERE status = 'POSTED'
            AND received_at >= ${window.start} AND received_at < ${window.end}) AS count,
          (SELECT sum(total) FROM purchase_returns WHERE status = 'POSTED'
            AND created_at >= ${window.start} AND created_at < ${window.end}) AS returned,
          (SELECT sum(amount) FROM supplier_payments WHERE status = 'POSTED'
            AND paid_on >= ${window.from}::date AND paid_on <= ${window.to}::date) AS paid`;
      return {
        received: money(row?.received),
        receiptCount: row?.count ?? 0,
        returned: money(row?.returned),
        paid: money(row?.paid),
      };
    };
    const daily = async (window: typeof now) => {
      const rows = await this.prisma.$queryRaw<Array<{ day: string; total: Prisma.Decimal }>>`
        SELECT to_char(received_at AT TIME ZONE ${SHOP_TZ}, 'YYYY-MM-DD') AS day, sum(total) AS total
        FROM goods_receipts WHERE status = 'POSTED'
          AND received_at >= ${window.start} AND received_at < ${window.end}
        GROUP BY 1`;
      return new Map(rows.map((row) => [row.day, row.total]));
    };
    const [current, prior, days, priorDays, suppliers] = await Promise.all([
      figures(now),
      figures(before),
      daily(now),
      daily(before),
      this.prisma.$queryRaw<
        Array<{
          id: string;
          code: string;
          name: string;
          received: Prisma.Decimal | null;
          returned: Prisma.Decimal | null;
          paid: Prisma.Decimal | null;
          owed: Prisma.Decimal | null;
          overdue: Prisma.Decimal | null;
        }>
      >`
        SELECT s.id::text, s.code, s.name,
          (SELECT sum(total) FROM goods_receipts g WHERE g.supplier_id = s.id AND g.status = 'POSTED'
            AND g.received_at >= ${now.start} AND g.received_at < ${now.end}) AS received,
          (SELECT sum(total) FROM purchase_returns r WHERE r.supplier_id = s.id AND r.status = 'POSTED'
            AND r.created_at >= ${now.start} AND r.created_at < ${now.end}) AS returned,
          (SELECT sum(amount) FROM supplier_payments p WHERE p.supplier_id = s.id AND p.status = 'POSTED'
            AND p.paid_on >= ${now.from}::date AND p.paid_on <= ${now.to}::date) AS paid,
          e.owed, e.overdue
        FROM suppliers s
        LEFT JOIN (
          -- As SupplierLedger.money(): payments and returns settle the oldest bills first.
          SELECT supplier_id, sum(amount) AS owed,
            greatest(0,
              coalesce(sum(amount) FILTER (
                WHERE kind IN ('OPENING', 'BILL', 'BILL_VOID') AND due_at <= now()), 0)
              + coalesce(sum(amount) FILTER (
                WHERE kind IN ('PAYMENT', 'PAYMENT_VOID', 'RETURN', 'RETURN_VOID')), 0)
            ) AS overdue
          FROM supplier_ledger_entries GROUP BY supplier_id
        ) e ON e.supplier_id = s.id`,
    ]);
    const rows = suppliers
      .map((row) => ({
        id: row.id,
        code: row.code,
        name: row.name,
        received: money(row.received),
        returned: money(row.returned),
        paid: money(row.paid),
        owed: money(row.owed),
        overdue: money(row.overdue),
      }))
      .filter(
        (row) =>
          row.received !== '0.00' ||
          row.returned !== '0.00' ||
          row.paid !== '0.00' ||
          row.owed !== '0.00',
      )
      .sort((a, b) => Number(b.owed) - Number(a.owed) || Number(b.received) - Number(a.received));
    const length = Math.round((now.end.getTime() - now.start.getTime()) / 86_400_000);
    return {
      from: query.from,
      to: query.to,
      previous,
      figures: current,
      previousFigures: prior,
      owed: money(suppliers.reduce((sum, row) => sum.plus(row.owed ?? ZERO), ZERO)),
      overdue: money(suppliers.reduce((sum, row) => sum.plus(row.overdue ?? ZERO), ZERO)),
      days: Array.from({ length }, (_, index) => ({
        date: addDays(query.from, index),
        received: money(days.get(addDays(query.from, index))),
        previous: money(priorDays.get(addDays(previous.from, index))),
      })),
      bySupplier: rows,
    };
  }

  /**
   * Cash in the drawers, day by day and location by location: what each
   * shift opened with, took and paid out, what it should have held and what
   * was counted. Figures come from `ShiftsService.read()`, as on the shift itself.
   */
  async cash(actor: AuthUser, query: ReportQuery): Promise<CashReport> {
    const locations = await this.locationsFor(actor, query.locationId);
    const ids = locations.map((place) => place.id);
    const sessions = await this.prisma.registerSession.findMany({
      where: {
        locationId: { in: ids },
        openedAt: { gte: startOf(query.from), lt: endOf(query.to) },
      },
      select: { id: true },
      orderBy: { openedAt: 'desc' },
    });
    const shifts = await Promise.all(sessions.map((session) => this.shifts.read(session.id)));
    const blank = (): CashFigures => ({
      shifts: 0,
      opening: '0.00',
      cashSales: '0.00',
      collected: '0.00',
      refunded: '0.00',
      cashIn: '0.00',
      cashOut: '0.00',
      expected: '0.00',
      counted: '0.00',
      difference: '0.00',
      open: 0,
    });
    const add = (into: CashFigures, shift: (typeof shifts)[number]) => {
      const plus = (a: string, b: string | null | undefined) =>
        new Prisma.Decimal(a).plus(b ?? '0').toFixed(2);
      const cashSales = shift.sales.byMethod.find((row) => row.method === 'CASH')?.amount ?? '0';
      into.shifts += 1;
      into.opening = plus(into.opening, shift.openingCash);
      into.cashSales = plus(into.cashSales, cashSales);
      into.collected = plus(into.collected, shift.collected);
      into.refunded = plus(into.refunded, shift.refunded);
      into.cashIn = plus(into.cashIn, shift.cashIn);
      into.cashOut = plus(into.cashOut, shift.cashOut);
      into.expected = plus(into.expected, shift.expectedCash);
      if (shift.status === 'CLOSED') {
        into.counted = plus(into.counted, shift.countedCash);
        into.difference = plus(into.difference, shift.difference);
      } else {
        into.open += 1;
      }
    };
    const totals = blank();
    const byDay = new Map<string, CashReport['days'][number]>();
    for (const shift of shifts) {
      add(totals, shift);
      const date = new Date(new Date(shift.openedAt).getTime() + 6 * 3_600_000)
        .toISOString()
        .slice(0, 10);
      const key = `${date}|${shift.location.id}`;
      const row = byDay.get(key) ?? { ...blank(), date, location: shift.location };
      add(row, shift);
      byDay.set(key, row);
    }
    return {
      from: query.from,
      to: query.to,
      locations,
      totals,
      days: [...byDay.values()].sort(
        (a, b) => b.date.localeCompare(a.date) || a.location.code.localeCompare(b.location.code),
      ),
      mismatches: shifts
        .filter(
          (shift) => shift.status === 'CLOSED' && shift.difference && shift.difference !== '0.00',
        )
        .sort((a, b) => Number(a.difference) - Number(b.difference))
        .map((shift) => ({
          shiftId: shift.id,
          number: shift.number,
          location: shift.location,
          openedBy: shift.openedBy?.fullName ?? '—',
          closedAt: shift.closedAt ?? shift.openedAt,
          expected: shift.expectedCash,
          counted: shift.countedCash ?? '0.00',
          difference: shift.difference ?? '0.00',
        })),
    };
  }

  /** The locations of these kinds where the reader holds `permission`, or the one asked for. */
  private async locationsFor(
    actor: AuthUser,
    locationId: string | undefined,
    permission: Permission = PERMISSIONS.SALE_VIEW,
    types: ReadonlyArray<'STORE' | 'WAREHOUSE' | 'FACTORY'> = SELLING_LOCATION_TYPES,
  ) {
    const places = locationsWithPermission(actor, permission);
    if (locationId && places !== 'all' && !places.includes(locationId)) {
      throw rejection(
        HttpStatus.FORBIDDEN,
        'PERMISSION_DENIED',
        'You may not see the sales of that location',
      );
    }
    return this.prisma.location.findMany({
      where: {
        type: { in: [...types] },
        ...(places === 'all' ? {} : { id: { in: places } }),
        ...(locationId ? { id: locationId } : {}),
      },
      select: { id: true, code: true, name: true },
      orderBy: { code: 'asc' },
    });
  }

  private posted(window: Window, alias = 's'): Prisma.Sql {
    const table = Prisma.raw(alias);
    return Prisma.sql`${table}.status = 'POSTED'
      AND ${table}.location_id = ANY(${window.ids}::uuid[])
      AND ${table}.created_at >= ${window.start} AND ${table}.created_at < ${window.end}`;
  }

  private async figures(window: Window, seesCost: boolean): Promise<ReportFigures> {
    const [sales] = await this.prisma.$queryRaw<
      Array<{ count: number; sales: Prisma.Decimal | null; discount: Prisma.Decimal | null }>
    >`
      SELECT count(*)::int AS count, sum(s.total) AS sales,
        sum(s.line_discount + s.bill_discount + s.promo_discount) AS discount
      FROM sales s WHERE ${this.posted(window)}`;
    const [lines] = await this.prisma.$queryRaw<
      Array<{ units: number | null; cost: Prisma.Decimal | null; unknown: number }>
    >`
      SELECT sum(l.quantity)::int AS units, sum(l.unit_cost * l.quantity) AS cost,
        count(*) FILTER (WHERE l.unit_cost IS NULL)::int AS unknown
      FROM sale_lines l JOIN sales s ON s.id = l.sale_id WHERE ${this.posted(window)}`;
    const [credit] = await this.prisma.$queryRaw<Array<{ amount: Prisma.Decimal | null }>>`
      SELECT sum(p.amount) AS amount
      FROM sale_payments p JOIN sales s ON s.id = p.sale_id
      WHERE p.method = 'CREDIT' AND ${this.posted(window)}`;
    const [returns] = await this.prisma.$queryRaw<
      Array<{ value: Prisma.Decimal | null; cost: Prisma.Decimal | null; unknown: number }>
    >`
      SELECT
        (SELECT sum(r.value) FROM sale_returns r
          WHERE r.location_id = ANY(${window.ids}::uuid[])
            AND r.created_at >= ${window.start} AND r.created_at < ${window.end}) AS value,
        sum(sl.unit_cost * rl.quantity) AS cost,
        count(*) FILTER (WHERE sl.unit_cost IS NULL)::int AS unknown
      FROM sale_return_lines rl
      JOIN sale_returns r ON r.id = rl.return_id
      JOIN sale_lines sl ON sl.id = rl.sale_line_id
      WHERE r.location_id = ANY(${window.ids}::uuid[])
        AND r.created_at >= ${window.start} AND r.created_at < ${window.end}`;
    const total = sales?.sales ?? ZERO;
    const returned = returns?.value ?? ZERO;
    const net = total.minus(returned);
    // Goods brought back give up their profit in the period they come back.
    const profit = net.minus(lines?.cost ?? ZERO).plus(returns?.cost ?? ZERO);
    const known = (lines?.unknown ?? 0) === 0 && (returns?.unknown ?? 0) === 0;
    return {
      sales: money(total),
      count: sales?.count ?? 0,
      units: lines?.units ?? 0,
      discount: money(sales?.discount),
      returns: money(returned),
      net: money(net),
      credit: money(credit?.amount),
      ...(seesCost ? { profit: known ? money(profit) : null } : {}),
    };
  }

  private async daily(window: Window) {
    const rows = await this.prisma.$queryRaw<
      Array<{ day: string; sales: Prisma.Decimal; count: number }>
    >`
      SELECT to_char(s.created_at AT TIME ZONE ${SHOP_TZ}, 'YYYY-MM-DD') AS day,
        sum(s.total) AS sales, count(*)::int AS count
      FROM sales s WHERE ${this.posted(window)}
      GROUP BY 1`;
    return new Map(rows.map((row) => [row.day, row]));
  }

  private async methods(window: Window) {
    const rows = await this.prisma.$queryRaw<
      Array<{ method: SalesReport['byMethod'][number]['method']; amount: Prisma.Decimal }>
    >`
      SELECT p.method::text AS method, sum(p.amount) AS amount
      FROM sale_payments p JOIN sales s ON s.id = p.sale_id
      WHERE ${this.posted(window)}
      GROUP BY p.method ORDER BY sum(p.amount) DESC`;
    return rows.map((row) => ({ method: row.method, amount: money(row.amount) }));
  }

  /**
   * Sales grouped one way, most first. Line totals are shared out with each
   * sale's bill discount, so the groups add up to the sales figure.
   */
  private async ranked(
    window: Window,
    by: 'location' | 'category' | 'product' | 'seller',
    seesCost: boolean,
    limit = 50,
  ): Promise<RankedRow[]> {
    const group = {
      location: Prisma.sql`loc.id, loc.name, loc.code`,
      category: Prisma.sql`cat.id, cat.name, ''::text`,
      product: Prisma.sql`p.id, p.name, p.code`,
      seller: Prisma.sql`u.id, u.full_name, ''::text`,
    }[by];
    const rows = await this.prisma.$queryRaw<
      Array<{
        id: string;
        name: string;
        code: string;
        sales: Prisma.Decimal;
        units: number;
        count: number;
        cost: Prisma.Decimal | null;
        unknown: number;
      }>
    >`
      WITH lines AS (
        SELECT l.*, s.location_id, s.cashier_id,
          -- The line's part of what the sale was paid, after the bill discount.
          CASE WHEN sum(l.total) OVER (PARTITION BY s.id) = 0 THEN 0
            ELSE l.total * s.total / sum(l.total) OVER (PARTITION BY s.id) END AS paid
        FROM sale_lines l JOIN sales s ON s.id = l.sale_id
        WHERE ${this.posted(window)}
      )
      SELECT g.id::text AS id, g.name, g.code,
        round(sum(x.paid), 2) AS sales, sum(x.quantity)::int AS units,
        count(DISTINCT x.sale_id)::int AS count,
        sum(x.unit_cost * x.quantity) AS cost,
        count(*) FILTER (WHERE x.unit_cost IS NULL)::int AS unknown
      FROM lines x
      JOIN product_variants v ON v.id = x.variant_id
      JOIN products p ON p.id = v.product_id
      JOIN categories cat ON cat.id = p.category_id
      JOIN locations loc ON loc.id = x.location_id
      JOIN users u ON u.id = x.cashier_id
      CROSS JOIN LATERAL (SELECT ${group}) AS g(id, name, code)
      GROUP BY g.id, g.name, g.code
      ORDER BY sum(x.paid) DESC, g.name
      LIMIT ${limit}`;
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      code: row.code,
      sales: money(row.sales),
      units: row.units,
      count: row.count,
      ...(seesCost
        ? { profit: row.unknown === 0 ? money(row.sales.minus(row.cost ?? ZERO)) : null }
        : {}),
    }));
  }

  /** Products on hand here that sold least in the period: what is sitting still. */
  private async slow(window: Window) {
    const rows = await this.prisma.$queryRaw<
      Array<{
        id: string;
        name: string;
        code: string;
        on_hand: number;
        units: number;
        sales: Prisma.Decimal;
        count: number;
      }>
    >`
      WITH stock AS (
        SELECT v.product_id, sum(sl.qty_on_hand)::int AS on_hand
        FROM stock_levels sl JOIN product_variants v ON v.id = sl.variant_id
        WHERE sl.location_id = ANY(${window.ids}::uuid[])
        GROUP BY v.product_id HAVING sum(sl.qty_on_hand) > 0
      ), sold AS (
        SELECT v.product_id, sum(l.quantity)::int AS units, sum(l.total) AS sales,
          count(DISTINCT l.sale_id)::int AS count
        FROM sale_lines l JOIN sales s ON s.id = l.sale_id
        JOIN product_variants v ON v.id = l.variant_id
        WHERE ${this.posted(window)}
        GROUP BY v.product_id
      )
      SELECT p.id::text AS id, p.name, p.code, st.on_hand,
        coalesce(so.units, 0) AS units, coalesce(so.sales, 0) AS sales,
        coalesce(so.count, 0) AS count
      FROM stock st JOIN products p ON p.id = st.product_id
      LEFT JOIN sold so ON so.product_id = st.product_id
      WHERE p.is_active
      ORDER BY coalesce(so.units, 0) ASC, st.on_hand DESC, p.name
      LIMIT 10`;
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      code: row.code,
      sales: money(row.sales),
      units: row.units,
      count: row.count,
      onHand: row.on_hand,
    }));
  }

  /** Lines sold for less than their cost, after their share of every discount. */
  private async belowCost(window: Window) {
    const rows = await this.prisma.$queryRaw<
      Array<{
        sale_id: string;
        number: string;
        created_at: Date;
        product: string;
        sku: string;
        quantity: number;
        paid_each: Prisma.Decimal;
        cost_each: Prisma.Decimal;
      }>
    >`
      WITH lines AS (
        SELECT l.*, s.number, s.created_at,
          CASE WHEN sum(l.total) OVER (PARTITION BY s.id) = 0 THEN 0
            ELSE l.total * s.total / sum(l.total) OVER (PARTITION BY s.id) END AS paid
        FROM sale_lines l JOIN sales s ON s.id = l.sale_id
        WHERE ${this.posted(window)}
      )
      SELECT x.sale_id::text, x.number, x.created_at, p.name AS product, v.sku, x.quantity,
        round(x.paid / x.quantity, 2) AS paid_each, round(x.unit_cost, 2) AS cost_each
      FROM lines x
      JOIN product_variants v ON v.id = x.variant_id
      JOIN products p ON p.id = v.product_id
      WHERE x.unit_cost IS NOT NULL AND x.paid < x.unit_cost * x.quantity
      ORDER BY (x.unit_cost * x.quantity - x.paid) DESC
      LIMIT 50`;
    return rows.map((row) => ({
      saleId: row.sale_id,
      number: row.number,
      createdAt: row.created_at.toISOString(),
      product: row.product,
      sku: row.sku,
      quantity: row.quantity,
      paidEach: money(row.paid_each),
      costEach: money(row.cost_each),
      loss: money(row.cost_each.minus(row.paid_each).times(row.quantity)),
    }));
  }
}
