import type { CartLine } from './cart';
import type { CounterCustomer } from './customer-picker';

/**
 * Sales put aside at a counter, kept in this browser only: the cashier holds
 * one while a customer fetches something and finishes it at the same counter.
 * Nothing is reserved in stock while a sale is held.
 */
export const MAX_HELD = 10;

export interface HeldSale {
  id: string;
  heldAt: string;
  billDiscount: string;
  lines: CartLine[];
  /** Who is buying, kept so a credit sale can be finished after resuming. */
  customer?: CounterCustomer | null;
}

/** The sale on the counter now, kept in this browser so a reload loses nothing. */
export interface OpenCart {
  billDiscount: string;
  lines: CartLine[];
  customer: CounterCustomer | null;
}

export const EMPTY_CART: OpenCart = { billDiscount: '', lines: [], customer: null };

export const cartKey = (userId: string, storeId: string) => `pos-cart:${userId}:${storeId}`;

export const NO_HELD: HeldSale[] = [];

export const heldKey = (userId: string, storeId: string) => `pos-held:${userId}:${storeId}`;

const isText = (value: unknown): value is string => typeof value === 'string';

function isLine(value: unknown): value is CartLine {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const line: Record<string, unknown> = { ...value };
  return (
    ['variantId', 'productId', 'name', 'kind', 'sku', 'unitPrice', 'discount'].every((key) =>
      isText(line[key]),
    ) &&
    typeof line.quantity === 'number' &&
    Number.isInteger(line.quantity) &&
    line.quantity >= 1 &&
    Array.isArray(line.categoryIds) &&
    line.categoryIds.every(isText) &&
    (line.minPrice === null || isText(line.minPrice)) &&
    (line.wholesalePrice === undefined ||
      line.wholesalePrice === null ||
      isText(line.wholesalePrice)) &&
    (line.typedPrice === undefined || isText(line.typedPrice)) &&
    (line.tiers === undefined || (Array.isArray(line.tiers) && line.tiers.every(isTier)))
  );
}

function isTier(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const tier: Record<string, unknown> = { ...value };
  return Number.isInteger(tier.minQuantity) && isText(tier.price);
}

function isCustomer(value: unknown): value is CounterCustomer {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const customer: Record<string, unknown> = { ...value };
  return (
    ['id', 'code', 'name', 'phone', 'balance'].every((key) => isText(customer[key])) &&
    (customer.kind === undefined || customer.kind === 'RETAIL' || customer.kind === 'WHOLESALE') &&
    (customer.creditLimit === undefined ||
      customer.creditLimit === null ||
      isText(customer.creditLimit))
  );
}

const isOptionalCustomer = (value: unknown) =>
  value === undefined || value === null || isCustomer(value);

/** The stored open cart, or `null` when it is not one. */
export function parseCart(raw: unknown): OpenCart | null {
  if (typeof raw !== 'object' || raw === null) {
    return null;
  }
  const cart: Record<string, unknown> = { ...raw };
  if (
    !isText(cart.billDiscount) ||
    !Array.isArray(cart.lines) ||
    !cart.lines.every(isLine) ||
    !isOptionalCustomer(cart.customer)
  ) {
    return null;
  }
  return {
    billDiscount: cart.billDiscount,
    lines: cart.lines,
    customer: isCustomer(cart.customer) ? cart.customer : null,
  };
}

function isHeld(value: unknown): value is HeldSale {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const held: Record<string, unknown> = { ...value };
  return (
    isText(held.id) &&
    isText(held.heldAt) &&
    isText(held.billDiscount) &&
    Array.isArray(held.lines) &&
    held.lines.every(isLine) &&
    isOptionalCustomer(held.customer)
  );
}

/** What was stored, or `null` when it is not a list of held sales. */
export function parseHeld(raw: unknown): HeldSale[] | null {
  return Array.isArray(raw) && raw.every(isHeld) ? raw : null;
}

/**
 * Puts a sale aside. `null` when the list is full: the counter says so
 * rather than dropping the oldest held sale without a word.
 */
export function hold(
  list: HeldSale[],
  lines: CartLine[],
  billDiscount: string,
  customer: CounterCustomer | null = null,
): HeldSale[] | null {
  if (list.length >= MAX_HELD) {
    return null;
  }
  return [
    { id: crypto.randomUUID(), heldAt: new Date().toISOString(), billDiscount, lines, customer },
    ...list,
  ];
}
