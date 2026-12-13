import {
  addMoney,
  belowMinimum,
  bestPromotion,
  compareMoney,
  discountWithinLimit,
  isZeroMoney,
  listPriceFor,
  priceSale,
  promoDiscountFor,
  subtractMoney,
  variantLabel,
  type DiscountLimit,
  type PosContext,
  type PriceList,
  type PriceTier,
  type PricedSale,
  type SalePaymentMethod,
  type VariantSearchHit,
  readAmount,
} from '@bag-erp/shared';

/**
 * The counter's cart and payments as plain data, so the rules are tested
 * without a screen. Amounts the cashier types stay text until they are valid
 * money; an empty box means zero.
 */
export interface CartLine {
  variantId: string;
  productId: string;
  name: string;
  kind: string;
  sku: string;
  /** The retail price. */
  unitPrice: string;
  /** For a wholesale customer; missing on carts held before wholesale. */
  wholesalePrice?: string | null;
  tiers?: PriceTier[];
  /** A price for one unit typed by hand on a wholesale sale; empty: the list price. */
  typedPrice?: string;
  quantity: number;
  /** Taka off this line in total, as typed. */
  discount: string;
  /** The product's category and its parent, for promotions. */
  categoryIds: string[];
  /** Below this the sale needs a manager; `null`: no floor. */
  minPrice: string | null;
}

export type RunningPromotion = PosContext['promotions'][number];

export interface PaymentLine {
  key: string;
  method: SalePaymentMethod;
  /** As typed. On the first line, empty means "whatever is left". */
  amount: string;
  reference: string;
  /** For an exchange slip: which return pays, and what it had left when added. */
  slip?: { id: string; number: string; left: string };
}

const MAX_QUANTITY = 10_000;

/** Typed money, or `null` when it is not an amount. Empty counts as zero. */
export function moneyOf(text: string): string | null {
  return text.trim() === '' ? '0' : readAmount(text);
}

export function lineFromHit(hit: VariantSearchHit): CartLine {
  return {
    variantId: hit.id,
    productId: hit.product.id,
    name: hit.product.name,
    kind: variantLabel(hit),
    sku: hit.sku,
    unitPrice: hit.retailPrice,
    wholesalePrice: hit.wholesalePrice,
    tiers: hit.tiers,
    typedPrice: '',
    quantity: 1,
    discount: '',
    categoryIds: hit.product.categoryIds,
    minPrice: hit.minPrice,
  };
}

/** A scanned item goes on its own line; scanning it again adds one to that line. */
export function addToCart(lines: CartLine[], hit: VariantSearchHit): CartLine[] {
  const existing = lines.find((line) => line.variantId === hit.id);
  if (existing) {
    return lines.map((line) =>
      line.variantId === hit.id
        ? { ...line, quantity: Math.min(MAX_QUANTITY, line.quantity + 1) }
        : line,
    );
  }
  return [...lines, lineFromHit(hit)];
}

export function setQuantity(lines: CartLine[], variantId: string, quantity: number): CartLine[] {
  if (!Number.isInteger(quantity) || quantity < 1) {
    return lines;
  }
  return lines.map((line) =>
    line.variantId === variantId ? { ...line, quantity: Math.min(MAX_QUANTITY, quantity) } : line,
  );
}

/** The list's price for a line at its quantity, as the API works it out. */
export function listPriceOf(line: CartLine, list: PriceList): string {
  return listPriceFor(
    {
      retailPrice: line.unitPrice,
      wholesalePrice: line.wholesalePrice ?? null,
      tiers: line.tiers ?? [],
    },
    list,
    line.quantity,
  );
}

/**
 * The price a line is sold at: a price typed by hand on a wholesale sale,
 * else the list price. `null` when what was typed is not an amount above zero.
 */
export function soldPriceOf(line: CartLine, list: PriceList): string | null {
  const typed = (line.typedPrice ?? '').trim();
  if (list !== 'WHOLESALE' || typed === '') {
    return listPriceOf(line, list);
  }
  const price = readAmount(typed);
  return price !== null && !isZeroMoney(price) ? price : null;
}

/** Whether a line's price was typed by hand and differs from the list. */
export function isTypedPrice(line: CartLine, list: PriceList): boolean {
  const sold = soldPriceOf(line, list);
  return (
    list === 'WHOLESALE' &&
    (line.typedPrice ?? '').trim() !== '' &&
    sold !== null &&
    compareMoney(sold, listPriceOf(line, list)) !== 0
  );
}

export interface CartTotals {
  sale: PricedSale | null;
  /** What each line sells at, one unit; the list price unless typed by hand. */
  prices: string[];
  /** The promotion on each line, as the API will apply it. */
  promotions: Array<RunningPromotion | null>;
  /** Lines that would go below their lowest price. */
  below: number[];
  /** What is wrong, in the order the cashier should see it. */
  problem:
    | null
    | 'BAD_AMOUNT'
    | 'LINE_DISCOUNT_TOO_BIG'
    | 'BILL_DISCOUNT_TOO_BIG'
    | 'DISCOUNT_NOT_ALLOWED'
    | 'DISCOUNT_OVER_LIMIT'
    | 'BELOW_MIN_PRICE';
}

/** Problems a manager's PIN can clear. */
export const NEEDS_APPROVAL: ReadonlyArray<CartTotals['problem']> = [
  'DISCOUNT_OVER_LIMIT',
  'DISCOUNT_NOT_ALLOWED',
  'BELOW_MIN_PRICE',
];

/**
 * The cart priced as the API will price it: the customer's price list (with
 * quantity steps on wholesale), prices typed by hand, promotions on retail
 * only, then the seller's discounts against their limit and the lowest prices.
 */
export function totalsOf(
  lines: CartLine[],
  billDiscount: string,
  limit: DiscountLimit,
  running: RunningPromotion[] = [],
  list: PriceList = 'RETAIL',
): CartTotals {
  const promotions = lines.map((line) =>
    list === 'RETAIL'
      ? bestPromotion(running, { id: line.productId, categoryIds: line.categoryIds })
      : null,
  );
  const listPrices = lines.map((line) => listPriceOf(line, list));
  const sold = lines.map((line) => soldPriceOf(line, list));
  const prices = sold.map((price, index) => price ?? listPrices[index] ?? '0');
  const bill = moneyOf(billDiscount);
  const discounts = lines.map((line) => moneyOf(line.discount));
  if (bill === null || discounts.some((value) => value === null) || sold.includes(null)) {
    return { sale: null, prices, promotions, below: [], problem: 'BAD_AMOUNT' };
  }
  const promoOf = (index: number) => {
    const promotion = promotions[index];
    const line = lines[index];
    return promotion && line
      ? promoDiscountFor(prices[index] ?? '0', line.quantity, promotion.percent)
      : '0';
  };
  const priced = priceSale(
    lines.map((line, index) => ({
      unitPrice: prices[index] ?? '0',
      quantity: line.quantity,
      promoDiscount: promoOf(index),
      discount: discounts[index] ?? '0',
    })),
    bill,
  );
  if (!priced.ok) {
    return { sale: null, prices, promotions, below: [], problem: priced.problem };
  }
  const sale = priced.sale;
  const below = belowMinimum(
    lines.map((line, index) => ({
      minPrice: line.minPrice,
      quantity: line.quantity,
      // Held against the list price: a price typed lower counts as the seller's.
      unitPrice: listPrices[index] ?? '0',
      promoDiscount: promoOf(index),
    })),
    sale,
  );
  if (!discountWithinLimit(sale.afterPromo, sale.discount, limit)) {
    return {
      sale,
      prices,
      promotions,
      below,
      problem: limit.allowed ? 'DISCOUNT_OVER_LIMIT' : 'DISCOUNT_NOT_ALLOWED',
    };
  }
  return {
    sale,
    prices,
    promotions,
    below,
    problem: below.length > 0 ? 'BELOW_MIN_PRICE' : null,
  };
}

export interface SettledPayments {
  /** Each line with its amount worked out; the first line takes what is left. */
  amounts: string[];
  /** Total less what is paid; zero when the payments match. */
  left: string;
  /** Cash part of the payments, if any. */
  cash: string | null;
  /** Cash handed over less the cash part; `null` until enough is handed over. */
  change: string | null;
  /**
   * What the customer handed over in cash: the "cash received" box, or the
   * cash line itself when more than the bill was typed there.
   */
  tendered: string | null;
  problem: null | 'BAD_AMOUNT' | 'OVERPAID' | 'UNDERPAID' | 'CASH_SHORT';
}

/** The payments against `total`: the first line takes what the others leave. */
export function settle(
  total: string,
  typedPayments: PaymentLine[],
  typedTendered: string,
): SettledPayments {
  const { payments, tendered } = cashHandedOver(total, typedPayments, typedTendered);
  const others = payments.slice(1).map((payment) => moneyOf(payment.amount));
  const typedFirst = payments[0]?.amount.trim() ?? '';
  const first = typedFirst === '' ? null : moneyOf(typedFirst);
  if (others.some((value) => value === null) || (typedFirst !== '' && first === null)) {
    return {
      amounts: [],
      left: total,
      cash: null,
      change: null,
      tendered: null,
      problem: 'BAD_AMOUNT',
    };
  }
  const othersSum = addMoney('0', ...others.map((value) => value ?? '0'));
  const firstAmount = first ?? subtractMoney(total, othersSum);
  if (compareMoney(firstAmount, '0') < 0) {
    return {
      amounts: [],
      left: total,
      cash: null,
      change: null,
      tendered: null,
      problem: 'OVERPAID',
    };
  }
  const amounts = [firstAmount, ...others.map((value) => value ?? '0')];
  const left = subtractMoney(total, addMoney('0', ...amounts));
  const cashIndex = payments.findIndex((payment) => payment.method === 'CASH');
  const cash = cashIndex === -1 ? null : (amounts[cashIndex] ?? null);
  const handed = tendered.trim() === '' ? null : moneyOf(tendered);
  let change: string | null = null;
  let problem: SettledPayments['problem'] = null;
  if (compareMoney(left, '0') < 0) {
    problem = 'OVERPAID';
  } else if (!isZeroMoney(left)) {
    problem = 'UNDERPAID';
  }
  if (cash !== null && tendered.trim() !== '') {
    if (handed === null) {
      problem = problem ?? 'BAD_AMOUNT';
    } else if (compareMoney(handed, cash) < 0) {
      problem = problem ?? 'CASH_SHORT';
    } else {
      change = subtractMoney(handed, cash);
    }
  }
  const handedOver = cash !== null && handed !== null ? handed : null;
  return { amounts, left, cash, change, tendered: handedOver, problem };
}

/**
 * A cashier who types the money the customer handed over into the cash line
 * (1500 for a bill of 1250) means "this much was given": the cash line pays
 * what the bill still needs and the rest is change. Only cash works this way;
 * too much on a card or bKash is still a mistake. It applies only when every
 * other line has an amount, so what the cash must pay is known.
 */
function cashHandedOver(
  total: string,
  payments: PaymentLine[],
  tendered: string,
): { payments: PaymentLine[]; tendered: string } {
  const cashIndex = payments.findIndex((payment) => payment.method === 'CASH');
  const cashLine = payments[cashIndex];
  if (!cashLine || cashLine.amount.trim() === '') {
    return { payments, tendered };
  }
  const typedCash = moneyOf(cashLine.amount);
  const others = payments
    .filter((_, index) => index !== cashIndex)
    .map((payment) => (payment.amount.trim() === '' ? null : moneyOf(payment.amount)));
  if (typedCash === null || others.some((value) => value === null)) {
    return { payments, tendered };
  }
  const due = subtractMoney(total, addMoney('0', ...others.map((value) => value ?? '0')));
  if (compareMoney(due, '0') <= 0 || compareMoney(typedCash, due) <= 0) {
    return { payments, tendered };
  }
  return {
    payments: payments.map((payment, index) =>
      index === cashIndex ? { ...payment, amount: due } : payment,
    ),
    tendered: tendered.trim() === '' ? typedCash : tendered,
  };
}
