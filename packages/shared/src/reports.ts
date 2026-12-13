import { z } from 'zod';
import { compareMoney, isZeroMoney, subtractMoney } from './money.js';
import { SALE_PAYMENT_METHODS } from './sales.js';

const id = z.uuid();
const place = z.object({ id, code: z.string(), name: z.string() });

// Periods

/** The longest period one report covers, so a query stays quick. */
export const MAX_REPORT_DAYS = 366;

const SHOP_OFFSET_MS = 6 * 3_600_000;
const DAY_MS = 86_400_000;

/** Today in the shop's calendar (UTC+6), as YYYY-MM-DD. */
export function shopToday(now: Date = new Date()): string {
  return new Date(now.getTime() + SHOP_OFFSET_MS).toISOString().slice(0, 10);
}

/** A YYYY-MM-DD date moved by whole days. */
export function addDays(date: string, days: number): string {
  return new Date(new Date(`${date}T00:00:00Z`).getTime() + days * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

/** Days from `from` to `to`, both counted. */
export function daysIn(from: string, to: string): number {
  return (
    Math.round(
      (new Date(`${to}T00:00:00Z`).getTime() - new Date(`${from}T00:00:00Z`).getTime()) / DAY_MS,
    ) + 1
  );
}

/** The same number of days just before a period: what it is compared with. */
export function previousPeriod(from: string, to: string): { from: string; to: string } {
  const length = daysIn(from, to);
  return { from: addDays(from, -length), to: addDays(from, -1) };
}

export const REPORT_RANGES = ['today', 'yesterday', '7d', '30d', 'month', 'last_month'] as const;
export type ReportRange = (typeof REPORT_RANGES)[number];

/** The dates a named range covers, in the shop's calendar. */
export function rangeDates(range: ReportRange, today: string): { from: string; to: string } {
  switch (range) {
    case 'today':
      return { from: today, to: today };
    case 'yesterday':
      return { from: addDays(today, -1), to: addDays(today, -1) };
    case '7d':
      return { from: addDays(today, -6), to: today };
    case '30d':
      return { from: addDays(today, -29), to: today };
    case 'month':
      return { from: `${today.slice(0, 8)}01`, to: today };
    case 'last_month': {
      const first = `${today.slice(0, 8)}01`;
      const end = addDays(first, -1);
      return { from: `${end.slice(0, 8)}01`, to: end };
    }
  }
}

export const reportQuerySchema = z
  .object({
    from: z.iso.date(),
    to: z.iso.date(),
    /** One location; left out: every location the reader may see. */
    locationId: id.optional(),
  })
  .refine((query) => query.from <= query.to, {
    message: 'The start is after the end',
    path: ['to'],
  })
  .refine((query) => daysIn(query.from, query.to) <= MAX_REPORT_DAYS, {
    message: `A report covers at most ${MAX_REPORT_DAYS} days`,
    path: ['from'],
  });
export type ReportQuery = z.infer<typeof reportQuerySchema>;

// Comparing with the period before

/**
 * The change from `before` to `now` as a percent with one decimal, or `null`
 * when there was nothing before to compare with.
 */
export function percentChange(now: string, before: string): number | null {
  if (isZeroMoney(before) || compareMoney(before, '0') < 0) {
    return null;
  }
  const change = (Number(subtractMoney(now, before)) / Number(before)) * 100;
  return Math.round(change * 10) / 10;
}

// The sales report

const figures = z.object({
  /** What customers paid for, after every discount. */
  sales: z.string(),
  count: z.number().int(),
  units: z.number().int(),
  /** Seller's discounts and promotions together. */
  discount: z.string(),
  /** Goods brought back in the period, at what was paid for them. */
  returns: z.string(),
  /** Sales less returns. */
  net: z.string(),
  /** Net less what the goods cost; only for those who see costs. `null` while a cost is unknown. */
  profit: z.string().nullable().optional(),
  /** Sales left on credit. */
  credit: z.string(),
});
export type ReportFigures = z.infer<typeof figures>;

const ranked = z.object({
  id,
  name: z.string(),
  /** A code for the row: SKU, store code, or empty. */
  code: z.string(),
  sales: z.string(),
  units: z.number().int(),
  count: z.number().int(),
  profit: z.string().nullable().optional(),
});
export type RankedRow = z.infer<typeof ranked>;

export const salesReportSchema = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
  previous: z.object({ from: z.iso.date(), to: z.iso.date() }),
  /** The locations covered. */
  locations: z.array(place),
  figures,
  previousFigures: figures,
  /** One row per day of the period, oldest first; `previous` is the matching day before. */
  days: z.array(
    z.object({
      date: z.iso.date(),
      sales: z.string(),
      count: z.number().int(),
      previous: z.string(),
    }),
  ),
  byLocation: z.array(ranked),
  byMethod: z.array(z.object({ method: z.enum(SALE_PAYMENT_METHODS), amount: z.string() })),
  byCategory: z.array(ranked),
  /** Best sellers by sales, most first (at most 10). */
  topProducts: z.array(ranked),
  /** In stock but sold least in the period (at most 10), with what is on hand. */
  slowProducts: z.array(ranked.extend({ onHand: z.number().int() })),
  bySeller: z.array(ranked),
  /** Lines sold for less than they cost; only for those who see costs. */
  belowCost: z
    .array(
      z.object({
        saleId: id,
        number: z.string(),
        createdAt: z.iso.datetime(),
        product: z.string(),
        sku: z.string(),
        quantity: z.number().int(),
        /** What one piece was really paid, after its share of every discount. */
        paidEach: z.string(),
        costEach: z.string(),
        loss: z.string(),
      }),
    )
    .optional(),
});
export type SalesReport = z.infer<typeof salesReportSchema>;

// The stock report

export const STOCK_MOVE_KINDS = [
  'OPENING',
  'ADJUSTMENT',
  'PURCHASE',
  'PURCHASE_RETURN',
  'PRODUCTION',
  'SALE',
  'SALE_RETURN',
  'SALE_VOID',
  'TRANSFER_OUT',
  'TRANSFER_IN',
  'RECEIPT_VOID',
  'RETURN_VOID',
  'PRODUCTION_VOID',
] as const;

export const stockReportQuerySchema = reportQuerySchema;

export const stockReportSchema = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
  locations: z.array(place),
  /** What is on hand now at each location; values at cost only for those who see costs. */
  byLocation: z.array(
    z.object({
      location: place,
      units: z.number().int(),
      costValue: z.string().nullable().optional(),
      retailValue: z.string(),
    }),
  ),
  /** Pieces in and out in the period, by why they moved. */
  movements: z.array(
    z.object({
      kind: z.enum(STOCK_MOVE_KINDS),
      in: z.number().int(),
      out: z.number().int(),
    }),
  ),
  /** One row per day: pieces that came in and went out. */
  days: z.array(z.object({ date: z.iso.date(), in: z.number().int(), out: z.number().int() })),
  transfers: z.object({
    /** Sent in the period. */
    sent: z.number().int(),
    sentUnits: z.number().int(),
    received: z.number().int(),
    /** On the way now, wherever they were sent from. */
    inTransit: z.number().int(),
    inTransitUnits: z.number().int(),
    /** Received short in the period. */
    short: z.number().int(),
  }),
  /** Items at or below their low-stock level now (at most 50). */
  lowStock: z.array(
    z.object({
      variantId: id,
      productId: id,
      name: z.string(),
      sku: z.string(),
      location: place,
      onHand: z.number().int(),
      reorderLevel: z.number().int(),
    }),
  ),
  lowStockCount: z.number().int(),
});
export type StockReport = z.infer<typeof stockReportSchema>;

// The purchasing report

const purchaseFigures = z.object({
  /** Bills received in the period, after supplier discount and with transport. */
  received: z.string(),
  receiptCount: z.number().int(),
  /** Goods sent back to suppliers in the period, at cost. */
  returned: z.string(),
  /** Paid to suppliers in the period. */
  paid: z.string(),
});

export const purchaseReportSchema = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
  previous: z.object({ from: z.iso.date(), to: z.iso.date() }),
  figures: purchaseFigures,
  previousFigures: purchaseFigures,
  /** Owed to every supplier now, and how much of it is past its due date. */
  owed: z.string(),
  overdue: z.string(),
  days: z.array(z.object({ date: z.iso.date(), received: z.string(), previous: z.string() })),
  bySupplier: z.array(
    z.object({
      id,
      code: z.string(),
      name: z.string(),
      received: z.string(),
      returned: z.string(),
      paid: z.string(),
      owed: z.string(),
      overdue: z.string(),
    }),
  ),
});
export type PurchaseReport = z.infer<typeof purchaseReportSchema>;

// The daily cash report

const cashFigures = z.object({
  shifts: z.number().int(),
  opening: z.string(),
  /** Cash taken for sales. */
  cashSales: z.string(),
  /** Cash customers paid toward what they owe. */
  collected: z.string(),
  refunded: z.string(),
  cashIn: z.string(),
  cashOut: z.string(),
  expected: z.string(),
  /** Over the closed shifts only. */
  counted: z.string(),
  /** Counted less expected over the closed shifts: negative when cash went missing. */
  difference: z.string(),
  /** Shifts still open, whose cash is not counted yet. */
  open: z.number().int(),
});
export type CashFigures = z.infer<typeof cashFigures>;

export const cashReportSchema = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
  locations: z.array(place),
  totals: cashFigures,
  /** One row per day and location that had a shift, newest first. */
  days: z.array(cashFigures.extend({ date: z.iso.date(), location: place })),
  /** Closed shifts whose count did not match, worst first. */
  mismatches: z.array(
    z.object({
      shiftId: id,
      number: z.string(),
      location: place,
      openedBy: z.string(),
      closedAt: z.iso.datetime(),
      expected: z.string(),
      counted: z.string(),
      difference: z.string(),
    }),
  ),
});
export type CashReport = z.infer<typeof cashReportSchema>;
