import { z } from 'zod';
import { isZeroMoney, moneySchema } from './money.js';
import { MONEY_METHODS, saleApprovalSchema } from './sales.js';

const id = z.uuid();
const person = z.object({ id, fullName: z.string() });
const place = z.object({ id, code: z.string(), name: z.string() });
const reason = z.string().trim().max(500);

// The money a returned piece is worth, shared by the screen and the API so
// both arrive at the same taka.

function toPaisa(amount: string): bigint {
  const [whole = '0', fraction = ''] = amount.trim().split('.');
  const sign = whole.startsWith('-') ? -1n : 1n;
  const size = BigInt(whole.replace('-', '')) * 100n + BigInt(fraction.padEnd(2, '0').slice(0, 2));
  return sign * size;
}

function fromPaisa(paisa: bigint): string {
  const sign = paisa < 0n ? '-' : '';
  const size = paisa < 0n ? -paisa : paisa;
  return `${sign}${size / 100n}.${String(size % 100n).padStart(2, '0')}`;
}

/** `n / d` rounded half up; both are positive or zero. */
function divideRounded(n: bigint, d: bigint): bigint {
  return (2n * n + d) / (2n * d);
}

/**
 * What each line of a sale was really paid, once the bill discount is shared
 * across the lines by their value: `lineTotals` are the lines after their own
 * discounts, `saleTotal` what the customer paid for the whole sale. The
 * shares add up to `saleTotal` to the paisa (the rounding goes to the lines
 * with the largest remainders).
 */
export function lineShares(lineTotals: string[], saleTotal: string): string[] {
  const totals = lineTotals.map(toPaisa);
  const sum = totals.reduce((all, total) => all + total, 0n);
  const target = toPaisa(saleTotal);
  if (sum === 0n) {
    return totals.map(() => '0.00');
  }
  const exact = totals.map((total) => total * target);
  const shares = exact.map((value) => value / sum);
  let left = target - shares.reduce((all, share) => all + share, 0n);
  const byRemainder = exact
    .map((value, index) => ({ index, remainder: value % sum }))
    .sort((a, b) =>
      b.remainder > a.remainder ? 1 : b.remainder < a.remainder ? -1 : a.index - b.index,
    );
  for (const { index } of byRemainder) {
    if (left <= 0n) {
      break;
    }
    shares[index] = (shares[index] ?? 0n) + 1n;
    left -= 1n;
  }
  return shares.map(fromPaisa);
}

export interface ReturnedSoFar {
  quantity: number;
  value: string;
}

/**
 * The money `quantity` more pieces of a line are worth, given the line's
 * `share` of the sale over `lineQuantity` pieces and what was returned from it
 * before. Counted on the running total, so returning a line piece by piece
 * gives back exactly its share, never a paisa more or less.
 */
export function returnValue(
  share: string,
  lineQuantity: number,
  before: ReturnedSoFar,
  quantity: number,
): string {
  if (lineQuantity <= 0 || quantity <= 0) {
    return '0.00';
  }
  const pieces = Math.min(before.quantity + quantity, lineQuantity);
  const upTo =
    pieces === lineQuantity
      ? toPaisa(share)
      : divideRounded(toPaisa(share) * BigInt(pieces), BigInt(lineQuantity));
  const value = upTo - toPaisa(before.value);
  return fromPaisa(value > 0n ? value : 0n);
}

/** Whole days from `soldAt` to `now`, in the shop's own time (UTC+6). */
export function daysSince(soldAt: Date, now: Date): number {
  const SHOP_OFFSET_MS = 6 * 3_600_000;
  const day = (when: Date) => Math.floor((when.getTime() + SHOP_OFFSET_MS) / 86_400_000);
  return day(now) - day(soldAt);
}

/** Past the days a cashier may take goods back on their own; `null` days: never late. */
export function isLateReturn(soldAt: Date, now: Date, returnDays: number | null): boolean {
  return returnDays !== null && daysSince(soldAt, now) > returnDays;
}

// Taking goods back

export const createSaleReturnSchema = z
  .object({
    /** Made once per return by the screen; sent twice, it is recorded once. */
    idempotencyKey: id,
    saleId: id,
    /** Where the goods come back: any store. */
    locationId: id,
    lines: z
      .array(z.object({ saleLineId: id, quantity: z.number().int().min(1).max(10_000) }))
      .min(1)
      .max(200)
      .refine(
        (lines) => new Set(lines.map((line) => line.saleLineId)).size === lines.length,
        'An item is listed twice',
      ),
    /** Taken off what the customer owes. */
    toAccount: moneySchema,
    /** Paid back now, and how. */
    refund: z
      .object({
        method: z.enum(MONEY_METHODS),
        amount: moneySchema.refine((value) => !isZeroMoney(value), 'Enter an amount above zero'),
        reference: z.string().trim().max(60).nullable(),
      })
      .nullable(),
    /** Kept to pay for other goods: an exchange slip used at the counter. */
    exchange: moneySchema,
    /** Why; required for a late return. */
    reason: reason.nullable(),
    /** A manager's approval for a return past the days allowed. */
    approval: saleApprovalSchema.nullable().optional(),
  })
  .refine((input) => input.reason === null || input.reason.length > 0, {
    message: 'Write a reason or leave it out',
    path: ['reason'],
  });
export type CreateSaleReturnInput = z.infer<typeof createSaleReturnSchema>;

export const saleReturnSchema = z.object({
  id,
  /** RET-00001, given by the software. */
  number: z.string(),
  sale: z.object({ id, number: z.string(), createdAt: z.iso.datetime() }),
  location: place,
  customer: z.object({ id, code: z.string(), name: z.string() }).nullable(),
  lines: z.array(
    z.object({
      saleLineId: id,
      productName: z.string(),
      variantLabel: z.string(),
      sku: z.string(),
      quantity: z.number().int(),
      value: z.string(),
    }),
  ),
  value: z.string(),
  toAccount: z.string(),
  refund: z
    .object({ method: z.enum(MONEY_METHODS), amount: z.string(), reference: z.string().nullable() })
    .nullable(),
  exchange: z.string(),
  /** What is left of the exchange slip to spend. */
  exchangeLeft: z.string(),
  late: z.boolean(),
  reason: z.string().nullable(),
  createdBy: person.nullable(),
  approvedBy: person.nullable(),
  createdAt: z.iso.datetime(),
});
export type SaleReturn = z.infer<typeof saleReturnSchema>;

export const saleReturnSummarySchema = saleReturnSchema.pick({
  id: true,
  number: true,
  sale: true,
  location: true,
  customer: true,
  value: true,
  exchangeLeft: true,
  createdAt: true,
});
export type SaleReturnSummary = z.infer<typeof saleReturnSummarySchema>;

export const saleReturnQuerySchema = z.object({
  /** RET-00001, or part of it. */
  number: z.string().trim().min(1).max(20),
});
export type SaleReturnQuery = z.infer<typeof saleReturnQuerySchema>;

// Voiding a sale or a customer's payment

export const voidSaleSchema = z.object({
  reason: reason.min(1, 'Write why the sale is voided'),
  /** A manager's approval when the person voiding may not do it alone. */
  approval: saleApprovalSchema.nullable().optional(),
});
export type VoidSaleInput = z.infer<typeof voidSaleSchema>;

export const voidCustomerPaymentSchema = z.object({
  reason: reason.min(1, 'Write why the payment is voided'),
});
export type VoidCustomerPaymentInput = z.infer<typeof voidCustomerPaymentSchema>;

// Merging two records of the same customer

export const mergeCustomerSchema = z.object({
  /** The duplicate: its purchases and what it owes move to this customer. */
  fromId: id,
});
export type MergeCustomerInput = z.infer<typeof mergeCustomerSchema>;
