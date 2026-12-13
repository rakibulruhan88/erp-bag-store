import { z } from 'zod';
import { addMoney, compareMoney, isZeroMoney, moneySchema, subtractMoney } from './money.js';
import { pageSchema, paginationQuerySchema } from './pagination.js';

const id = z.uuid();

// Price lists: who pays which price

/**
 * The prices a sale is made at. A customer marked WHOLESALE buys at the
 * wholesale price (and its quantity steps); everyone else at retail.
 */
export const PRICE_LISTS = ['RETAIL', 'WHOLESALE'] as const;
export type PriceList = (typeof PRICE_LISTS)[number];

/** Where goods may be sold from: the stores, and the warehouse for wholesale. */
export const SELLING_LOCATION_TYPES = ['STORE', 'WAREHOUSE'] as const;

// Quantity steps on the wholesale price

/** "From `minQuantity` pieces, `price` each." */
export interface PriceTier {
  minQuantity: number;
  price: string;
}

export const MAX_PRICE_TIERS = 5;

export const priceTierSchema = z.object({
  minQuantity: z.number().int().min(2).max(100_000),
  price: moneySchema.refine((value) => !isZeroMoney(value), 'Enter a price above zero'),
});

/** Every variant's steps, replaced together or not at all. */
export const setPriceTiersSchema = z.object({
  variants: z
    .array(
      z.object({
        variantId: id,
        tiers: z
          .array(priceTierSchema)
          .max(MAX_PRICE_TIERS)
          .refine(
            (tiers) => new Set(tiers.map((tier) => tier.minQuantity)).size === tiers.length,
            'The same quantity is listed twice',
          ),
      }),
    )
    .min(1)
    .max(200)
    .refine(
      (list) => new Set(list.map((item) => item.variantId)).size === list.length,
      'The same variant is listed twice',
    ),
});
export type SetPriceTiersInput = z.infer<typeof setPriceTiersSchema>;

export type TierProblem = 'TIER_NOT_BELOW' | 'TIER_ORDER';

/**
 * What is wrong with a variant's steps, if anything. Each step must be below
 * the price it improves on (the wholesale price, or retail when there is
 * none), and more pieces never cost more each.
 */
export function tierProblem(
  variant: { retailPrice: string; wholesalePrice: string | null },
  tiers: PriceTier[],
): TierProblem | null {
  const base = variant.wholesalePrice ?? variant.retailPrice;
  const sorted = [...tiers].sort((a, b) => a.minQuantity - b.minQuantity);
  let previous = base;
  for (const [index, tier] of sorted.entries()) {
    if (compareMoney(tier.price, base) >= 0) {
      return 'TIER_NOT_BELOW';
    }
    if (index > 0 && compareMoney(tier.price, previous) > 0) {
      return 'TIER_ORDER';
    }
    previous = tier.price;
  }
  return null;
}

/**
 * The price of one unit on a list, for this many pieces: retail on the retail
 * list; on the wholesale list the deepest step reached, else the wholesale
 * price, else retail. A step is never dearer than the price it improves on,
 * even if that price was lowered after the step was set. The counter and the
 * API both price with this.
 */
export function listPriceFor(
  variant: { retailPrice: string; wholesalePrice: string | null; tiers: PriceTier[] },
  list: PriceList,
  quantity: number,
): string {
  if (list === 'RETAIL') {
    return variant.retailPrice;
  }
  const base = variant.wholesalePrice ?? variant.retailPrice;
  const reached = tierReached(variant.tiers, quantity);
  return reached && compareMoney(reached.price, base) < 0 ? reached.price : base;
}

/** The step a quantity has reached on the wholesale list, if any. */
export function tierReached(tiers: PriceTier[], quantity: number): PriceTier | null {
  return (
    tiers
      .filter((tier) => quantity >= tier.minQuantity)
      .sort((a, b) => b.minQuantity - a.minQuantity)[0] ?? null
  );
}

/** The next step up from a quantity, to tell the seller "3 more for ৳…". */
export function nextTier(tiers: PriceTier[], quantity: number): PriceTier | null {
  return (
    tiers
      .filter((tier) => tier.minQuantity > quantity)
      .sort((a, b) => a.minQuantity - b.minQuantity)[0] ?? null
  );
}

// Credit limits

/** Whether `adding` more on credit takes a balance over its limit; `null` limit: none. */
export function overCreditLimit(balance: string, adding: string, limit: string | null): boolean {
  return limit !== null && compareMoney(addMoney(balance, adding), limit) > 0;
}

/** What may still be given on credit under a limit; `null` when there is no limit. */
export function creditLeft(balance: string, limit: string | null): string | null {
  if (limit === null) {
    return null;
  }
  const left = subtractMoney(limit, balance);
  return compareMoney(left, '0') > 0 ? left : '0.00';
}

// How old what is owed is

/** Whole days between two moments by the shop's calendar (UTC+6), as `daysSince` in returns. */
function shopDaysBetween(from: Date, to: Date): number {
  const SHOP_OFFSET_MS = 6 * 3_600_000;
  const day = (when: Date) => Math.floor((when.getTime() + SHOP_OFFSET_MS) / 86_400_000);
  return day(to) - day(from);
}

export const AGING_BUCKETS = ['current', 'days31to60', 'days61to90', 'over90'] as const;
export type AgingBucket = (typeof AGING_BUCKETS)[number];

/** The bucket for a debt this many days old: 0–30, 31–60, 61–90, over 90. */
export function agingBucketOf(days: number): AgingBucket {
  if (days <= 30) {
    return 'current';
  }
  if (days <= 60) {
    return 'days31to60';
  }
  return days <= 90 ? 'days61to90' : 'over90';
}

export type AgingBuckets = Record<AgingBucket, string>;

export interface AgedBalance {
  buckets: AgingBuckets;
  /** Owed for longer than the customer's credit days; `0.00` with no credit days. */
  overdue: string;
  /** Age in days of the oldest taka still owed; `null` when nothing is owed. */
  oldestDays: number | null;
}

/**
 * Splits a balance by age. Payments settle the oldest debts first, so what is
 * still owed is the newest debts: `openParts` are those, each with when it
 * was added (the API finds them with one window query).
 */
export function ageBalance(
  openParts: Array<{ amount: string; at: Date }>,
  now: Date,
  creditDays: number | null,
): AgedBalance {
  const buckets: AgingBuckets = {
    current: '0.00',
    days31to60: '0.00',
    days61to90: '0.00',
    over90: '0.00',
  };
  let overdue = '0.00';
  let oldestDays: number | null = null;
  for (const part of openParts) {
    const days = shopDaysBetween(part.at, now);
    const bucket = agingBucketOf(days);
    buckets[bucket] = addMoney(buckets[bucket], part.amount);
    if (creditDays !== null && days > creditDays) {
      overdue = addMoney(overdue, part.amount);
    }
    oldestDays = oldestDays === null ? days : Math.max(oldestDays, days);
  }
  return { buckets, overdue, oldestDays };
}

const bucketsSchema = z.object({
  current: z.string(),
  days31to60: z.string(),
  days61to90: z.string(),
  over90: z.string(),
});

export const agedBalanceSchema = z.object({
  buckets: bucketsSchema,
  overdue: z.string(),
  oldestDays: z.number().int().nullable(),
});

export const agingQuerySchema = paginationQuerySchema.extend({
  kind: z.enum(['all', ...PRICE_LISTS]).default('all'),
  search: z.string().trim().max(40).optional(),
  /** `overdue`: only those owing past their credit days. */
  filter: z.enum(['all', 'overdue', 'over_limit']).default('all'),
});
export type AgingQuery = z.infer<typeof agingQuerySchema>;

export const agingRowSchema = z.object({
  id,
  code: z.string(),
  name: z.string(),
  kind: z.enum(PRICE_LISTS),
  balance: z.string(),
  creditLimit: z.string().nullable(),
  creditDays: z.number().int().nullable(),
  buckets: bucketsSchema,
  overdue: z.string(),
  oldestDays: z.number().int().nullable(),
});
export type AgingRow = z.infer<typeof agingRowSchema>;

export const agingPageSchema = pageSchema(agingRowSchema).extend({
  /** Over every customer the filters match, all pages together. */
  totals: bucketsSchema.extend({ balance: z.string(), overdue: z.string() }),
});
export type AgingPage = z.infer<typeof agingPageSchema>;
