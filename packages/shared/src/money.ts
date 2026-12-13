import { z } from 'zod';

/**
 * Money travels as a decimal string of taka, such as "1250.50": never a
 * JavaScript number, which cannot hold every amount exactly. The database
 * stores it as NUMERIC(14,2). Use `compareMoney` to compare two amounts.
 */
export const moneySchema = z
  .string()
  .trim()
  .regex(/^\d{1,12}(\.\d{1,2})?$/, 'Enter an amount such as 1250 or 1250.50');

export type Money = z.infer<typeof moneySchema>;

const BANGLA_DIGITS = '০১২৩৪৫৬৭৮৯';

/** "১২৫০" → "1250": Bangla digits as the ones the software reads. Other text is kept. */
export function toLatinDigits(text: string): string {
  return text.replace(/[০-৯]/g, (digit) => String(BANGLA_DIGITS.indexOf(digit)));
}

/**
 * Typed money in the ways people write it in a shop: Bangla digits, commas,
 * "৳", "Tk", "/-" and spaces ("৳ ১,২৫০/-", "Tk 1,250") all read as "1250".
 */
export function cleanAmount(text: string): string {
  return toLatinDigits(text)
    .replace(/৳|tk\.?|taka|\/-/gi, '')
    .replace(/[,\s]/g, '')
    .trim();
}

/** A typed amount as money, or `null` when it is not one. Empty is `null`, not zero. */
export function readAmount(text: string): string | null {
  const cleaned = cleanAmount(text);
  return cleaned !== '' && moneySchema.safeParse(cleaned).success ? cleaned : null;
}

/** A typed count of pieces ("১২", "12", " 12 "), or `null` when it is not a whole number. */
export function readCount(text: string): number | null {
  const cleaned = toLatinDigits(text).replace(/[,\s]/g, '');
  if (!/^\d{1,9}$/.test(cleaned)) {
    return null;
  }
  return Number.parseInt(cleaned, 10);
}

/** The amount in paisa, as an exact integer. */
function toMinorUnits(amount: string): bigint {
  const [whole = '0', fraction = ''] = amount.split('.');
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0').slice(0, 2));
}

/** Negative, zero or positive, as `a` is less than, equal to or greater than `b`. */
export function compareMoney(a: string, b: string): number {
  const difference = toMinorUnits(a) - toMinorUnits(b);
  return difference < 0n ? -1 : difference > 0n ? 1 : 0;
}

export function isZeroMoney(amount: string): boolean {
  return toMinorUnits(amount) === 0n;
}

/** "1250.5" → "1250.50": the one form amounts are stored and sent in. */
export function normalizeMoney(amount: string): string {
  const minor = toMinorUnits(amount);
  return `${minor / 100n}.${String(minor % 100n).padStart(2, '0')}`;
}

const DECIMAL = /^\d{1,14}(\.\d{1,4})?$/;

/** The amount in hundredths of a paisa (4 decimal places), as an exact integer. */
function toTenThousandths(amount: string): bigint {
  const [whole = '0', fraction = ''] = amount.split('.');
  return BigInt(whole) * 10_000n + BigInt(fraction.padEnd(4, '0').slice(0, 4));
}

/** `n / d` rounded half away from zero; `d` is positive. */
function divideRounded(n: bigint, d: bigint): bigint {
  return n >= 0n ? (2n * n + d) / (2n * d) : -((-2n * n + d) / (2n * d));
}

function signed(value: bigint, places: 1 | 2): string {
  const scale = places === 2 ? 100n : 10n;
  const sign = value < 0n ? '-' : '';
  const size = value < 0n ? -value : value;
  return `${sign}${size / scale}.${String(size % scale).padStart(places, '0')}`;
}

export interface UnitProfit {
  /** Selling price less cost, in taka with two decimals; negative when sold at a loss. */
  profit: string;
  /** Profit as a share of the selling price, one decimal ("33.3"); `null` at a price of 0. */
  marginPercent: string | null;
}

/**
 * Profit on one unit sold at `price` that cost `cost` (cost may carry four
 * decimals, as the average cost does). `null` when either is not an amount,
 * for example while a price is being typed.
 */
export function unitProfit(price: string, cost: string): UnitProfit | null {
  const p = price.trim();
  const c = cost.trim();
  if (!DECIMAL.test(p) || !DECIMAL.test(c)) {
    return null;
  }
  const priceUnits = toTenThousandths(p);
  const profitUnits = priceUnits - toTenThousandths(c);
  return {
    profit: signed(divideRounded(profitUnits, 100n), 2),
    marginPercent:
      priceUnits === 0n ? null : signed(divideRounded(profitUnits * 1000n, priceUnits), 1),
  };
}

function fromMinorUnits(minor: bigint): string {
  const sign = minor < 0n ? '-' : '';
  const size = minor < 0n ? -minor : minor;
  return `${sign}${size / 100n}.${String(size % 100n).padStart(2, '0')}`;
}

/** The exact sum of amounts; a negative result keeps its sign. */
export function addMoney(...amounts: string[]): string {
  return fromMinorUnits(amounts.reduce((sum, amount) => sum + toMinorUnits(amount), 0n));
}

/** `a` less `b`, exactly; may be negative. */
export function subtractMoney(a: string, b: string): string {
  return fromMinorUnits(toMinorUnits(a) - toMinorUnits(b));
}

/** An amount times a whole quantity, exactly. */
export function multiplyMoney(amount: string, quantity: number): string {
  return fromMinorUnits(toMinorUnits(amount) * BigInt(quantity));
}

/** Negative, zero or positive, as `a1 × a2` is less than, equal to or more than `b1 × b2`. */
export function compareProducts(a1: string, a2: string, b1: string, b2: string): number {
  const difference = toMinorUnits(a1) * toMinorUnits(a2) - toMinorUnits(b1) * toMinorUnits(b2);
  return difference < 0n ? -1 : difference > 0n ? 1 : 0;
}

/** `percent` per cent of `amount`, rounded half up to the paisa. */
export function percentOf(amount: string, percent: string): string {
  // paisa × hundredths of a per cent ÷ 10,000, rounded.
  return fromMinorUnits((toMinorUnits(amount) * toMinorUnits(percent) + 5_000n) / 10_000n);
}

/**
 * Whether `part` is at most `percent` per cent of `whole`, exactly. `percent`
 * may carry two decimals ("12.5"). For discount limits.
 */
export function withinPercent(part: string, whole: string, percent: string): boolean {
  // part / whole <= percent / 100, cross-multiplied in whole paisa and hundredths of a per cent.
  return toMinorUnits(part) * 10_000n <= toMinorUnits(whole) * toMinorUnits(percent);
}
