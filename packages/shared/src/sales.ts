import { z } from 'zod';
import {
  addMoney,
  compareMoney,
  compareProducts,
  isZeroMoney,
  moneySchema,
  multiplyMoney,
  percentOf,
  subtractMoney,
  withinPercent,
} from './money.js';
import { paginationQuerySchema, pageSchema } from './pagination.js';
import { PRICE_LISTS } from './wholesale.js';

const id = z.uuid();
const person = z.object({ id, fullName: z.string() });
const place = z.object({ id, code: z.string(), name: z.string() });
const note = z.string().trim().max(500).nullable();

/** How a customer at the counter pays (suppliers are paid differently: see purchasing). */
export const SALE_PAYMENT_METHODS = [
  'CASH',
  'CARD',
  'BKASH',
  'NAGAD',
  'ROCKET',
  'BANK',
  'CREDIT',
  /** Paid with an exchange slip: goods brought back for other goods. */
  'EXCHANGE',
] as const;
export type SalePaymentMethod = (typeof SALE_PAYMENT_METHODS)[number];

/** Ways money comes in: every method except credit, which is money not yet paid. */
export const MONEY_METHODS = ['CASH', 'CARD', 'BKASH', 'NAGAD', 'ROCKET', 'BANK'] as const;
export type MoneyMethod = (typeof MONEY_METHODS)[number];

/** Most lines one sale may have. */
export const MAX_SALE_LINES = 200;

// Pricing, shared by the POS screen and the API so both count the same way.

export interface SaleLineInput {
  unitPrice: string;
  quantity: number;
  /** Taken off by a promotion, before the seller's discount. Zero when none. */
  promoDiscount?: string;
  /** Taka off this line, in total (not per unit), given by the seller. */
  discount: string;
}

export interface PricedSale {
  /** Before any discount. */
  gross: string;
  /** Taken off by promotions: not the seller's discount, not held to their limit. */
  promoDiscount: string;
  /** Gross less promotions: what the seller's discount is measured against. */
  afterPromo: string;
  lineTotals: string[];
  lineDiscount: string;
  /** Lines after their own discounts. */
  subtotal: string;
  billDiscount: string;
  /** The seller's discounts together: lines and bill (promotions apart). */
  discount: string;
  total: string;
}

export type PricingProblem = 'LINE_DISCOUNT_TOO_BIG' | 'BILL_DISCOUNT_TOO_BIG';

/** The sale's figures, or why they cannot be: a discount larger than what it applies to. */
export function priceSale(
  lines: SaleLineInput[],
  billDiscount: string,
): { ok: true; sale: PricedSale } | { ok: false; problem: PricingProblem; line?: number } {
  const lineTotals: string[] = [];
  for (const [index, line] of lines.entries()) {
    const afterPromo = subtractMoney(
      multiplyMoney(line.unitPrice, line.quantity),
      line.promoDiscount ?? '0',
    );
    if (compareMoney(line.discount, afterPromo) > 0) {
      return { ok: false, problem: 'LINE_DISCOUNT_TOO_BIG', line: index };
    }
    lineTotals.push(subtractMoney(afterPromo, line.discount));
  }
  const gross = addMoney('0', ...lines.map((line) => multiplyMoney(line.unitPrice, line.quantity)));
  const promoDiscount = addMoney('0', ...lines.map((line) => line.promoDiscount ?? '0'));
  const lineDiscount = addMoney('0', ...lines.map((line) => line.discount));
  const subtotal = addMoney('0', ...lineTotals);
  if (compareMoney(billDiscount, subtotal) > 0) {
    return { ok: false, problem: 'BILL_DISCOUNT_TOO_BIG' };
  }
  return {
    ok: true,
    sale: {
      gross,
      promoDiscount,
      afterPromo: subtractMoney(gross, promoDiscount),
      lineTotals,
      lineDiscount,
      subtotal,
      billDiscount: addMoney(billDiscount),
      discount: addMoney(lineDiscount, billDiscount),
      total: subtractMoney(subtotal, billDiscount),
    },
  };
}

/** What a promotion of `percent` takes off a line. */
export function promoDiscountFor(unitPrice: string, quantity: number, percent: string): string {
  return percentOf(multiplyMoney(unitPrice, quantity), percent);
}

/**
 * The lines the seller's discounts would take below their lowest price: each
 * line's total, less its share of the bill discount, against its floor times
 * the quantity. A promotion is the shop's own decision, so a line already
 * below its floor after its promotion is held only to that promotion price.
 */
export function belowMinimum(
  lines: Array<{
    minPrice: string | null;
    quantity: number;
    unitPrice: string;
    promoDiscount?: string;
  }>,
  sale: PricedSale,
): number[] {
  const subtotal = sale.subtotal;
  const afterBill = subtractMoney(subtotal, sale.billDiscount);
  return lines.flatMap((line, index) => {
    const total = sale.lineTotals[index] ?? '0';
    if (line.minPrice === null || isZeroMoney(subtotal)) {
      return [];
    }
    const afterPromo = subtractMoney(
      multiplyMoney(line.unitPrice, line.quantity),
      line.promoDiscount ?? '0',
    );
    const floorTimesQuantity = multiplyMoney(line.minPrice, line.quantity);
    const floor =
      compareMoney(afterPromo, floorTimesQuantity) < 0 ? afterPromo : floorTimesQuantity;
    // total × (subtotal − bill) ÷ subtotal < floor, without dividing.
    return compareProducts(total, afterBill, floor, subtotal) < 0 ? [index] : [];
  });
}

/**
 * How much discount someone may give on one sale. `null` in a field means no
 * limit there; `allowed: false` means none at all.
 */
export const discountLimitSchema = z.object({
  allowed: z.boolean(),
  /** Largest share of the sale before discount, in per cent. */
  percent: z.string().nullable(),
  /** Largest discount in taka. */
  amount: z.string().nullable(),
});
export type DiscountLimit = z.infer<typeof discountLimitSchema>;

/** Whether `discount` on a sale worth `gross` before discount fits the limit. */
export function discountWithinLimit(
  gross: string,
  discount: string,
  limit: DiscountLimit,
): boolean {
  if (isZeroMoney(discount)) {
    return true;
  }
  if (!limit.allowed) {
    return false;
  }
  if (limit.amount !== null && compareMoney(discount, limit.amount) > 0) {
    return false;
  }
  return limit.percent === null || withinPercent(discount, gross, limit.percent);
}

/** The total brought down to a round figure, such as 1,437 to 1,430 (step 10) or 1,400 (step 100). */
export function roundDownBy(total: string, step: 10 | 50 | 100): string {
  const whole = Math.floor(Number(total.split('.')[0] ?? '0') / step) * step;
  return subtractMoney(total, `${whole}`);
}

// Shifts

export const openShiftSchema = z.object({
  locationId: id,
  /** The cash counted into the drawer at the start. */
  openingCash: moneySchema,
});
export type OpenShiftInput = z.infer<typeof openShiftSchema>;

export const CASH_MOVEMENT_KINDS = ['IN', 'OUT'] as const;

export const cashMovementInputSchema = z.object({
  kind: z.enum(CASH_MOVEMENT_KINDS),
  amount: moneySchema.refine((value) => !isZeroMoney(value), 'Enter an amount above zero'),
  reason: z.string().trim().min(3).max(200),
});
export type CashMovementInput = z.infer<typeof cashMovementInputSchema>;

export const closeShiftSchema = z.object({
  /** The cash counted in the drawer at the end. */
  countedCash: moneySchema,
  note,
});
export type CloseShiftInput = z.infer<typeof closeShiftSchema>;

export const shiftSchema = z.object({
  id,
  /** SH-00001, given by the software. */
  number: z.string(),
  location: place,
  status: z.enum(['OPEN', 'CLOSED']),
  openedBy: person.nullable(),
  openedAt: z.iso.datetime(),
  openingCash: z.string(),
  sales: z.object({
    count: z.number().int(),
    total: z.string(),
    /** Taken in by each method. */
    byMethod: z.array(z.object({ method: z.enum(SALE_PAYMENT_METHODS), amount: z.string() })),
  }),
  /** Cash customers paid toward what they owe, into this drawer. */
  collected: z.string(),
  /** Cash paid back from this drawer for goods brought back. */
  refunded: z.string(),
  cashIn: z.string(),
  cashOut: z.string(),
  /** Opening cash, plus cash taken and collected, plus cash put in, less cash taken out and refunded. */
  expectedCash: z.string(),
  movements: z.array(
    z.object({
      id,
      kind: z.enum(CASH_MOVEMENT_KINDS),
      amount: z.string(),
      reason: z.string(),
      at: z.iso.datetime(),
      by: person.nullable(),
    }),
  ),
  closedBy: person.nullable(),
  closedAt: z.iso.datetime().nullable(),
  countedCash: z.string().nullable(),
  /** Counted less expected: negative when cash is missing. */
  difference: z.string().nullable(),
  closeNote: z.string().nullable(),
});
export type Shift = z.infer<typeof shiftSchema>;

// The POS screen

export const posContextQuerySchema = z.object({ locationId: id.optional() });
export type PosContextQuery = z.infer<typeof posContextQuerySchema>;

export const posContextSchema = z.object({
  /** Stores where this user may sell. */
  stores: z.array(place),
  store: place.nullable(),
  /** This user's open shift, wherever it is. */
  shift: shiftSchema.nullable(),
  discount: discountLimitSchema,
  /** Running today at this store; the counter applies them as the API will. */
  promotions: z.array(
    z.object({
      id,
      name: z.string(),
      percent: z.string(),
      productId: id.nullable(),
      categoryId: id.nullable(),
    }),
  ),
  business: z.object({ name: z.string(), phone: z.string(), address: z.string() }),
  receiptFooter: z.string(),
  /** What this user may do with customers at the counter, at this store. */
  customers: z.object({
    find: z.boolean(),
    add: z.boolean(),
    credit: z.boolean(),
    /** May sell on credit past a customer's limit without a manager. */
    overLimit: z.boolean(),
  }),
  /** May type a price by hand on a wholesale sale here. */
  priceOverride: z.boolean(),
});
export type PosContext = z.infer<typeof posContextSchema>;

// Sales

/**
 * A manager's approval: their username and PIN typed at the counter, or a
 * request they approved from wherever they are (`approval_requests`), which
 * holds only for the cart or return it was asked for.
 */
export const saleApprovalSchema = z.union([
  z.object({
    username: z.string().trim().min(1).max(60),
    pin: z.string().regex(/^\d{4,6}$/),
  }),
  z.object({ requestId: z.uuid() }),
]);
export type SaleApproval = z.infer<typeof saleApprovalSchema>;

/** Setting one's own approval PIN, confirmed with one's password. */
export const setApprovalPinSchema = z.object({
  pin: z.string().regex(/^\d{4,6}$/, 'Four to six digits'),
  password: z.string().min(1).max(200),
});
export type SetApprovalPinInput = z.infer<typeof setApprovalPinSchema>;

export const approvalPinStatusSchema = z.object({ isSet: z.boolean() });
export type ApprovalPinStatus = z.infer<typeof approvalPinStatusSchema>;

export const createSaleSchema = z
  .object({
    /** Made once per sale by the screen; sending the same sale twice records it once. */
    idempotencyKey: id,
    locationId: id,
    lines: z
      .array(
        z.object({
          variantId: id,
          quantity: z.number().int().min(1).max(10_000),
          discount: moneySchema,
          /**
           * A price typed by hand for one unit, on a wholesale sale only; needs
           * `sale.price_override`. Left out: the list price.
           */
          unitPrice: moneySchema
            .refine((value) => !isZeroMoney(value), 'Enter a price above zero')
            .nullable()
            .optional(),
        }),
      )
      .min(1)
      .max(MAX_SALE_LINES)
      .refine(
        (lines) => new Set(lines.map((line) => line.variantId)).size === lines.length,
        'An item is listed twice',
      ),
    billDiscount: moneySchema,
    /** Who is buying; required for any part left on credit. */
    customerId: id.nullable().optional(),
    payments: z
      .array(
        z.object({
          method: z.enum(SALE_PAYMENT_METHODS),
          amount: moneySchema.refine((value) => !isZeroMoney(value), 'Enter an amount above zero'),
          /** A transaction number for bKash, card and the like. */
          reference: z.string().trim().max(60).nullable(),
          /** For an exchange slip: the return it comes from. */
          returnId: id.nullable().optional(),
        }),
      )
      .max(SALE_PAYMENT_METHODS.length + 3)
      .refine(
        (payments) =>
          payments.every(
            (payment) => (payment.method === 'EXCHANGE') === Boolean(payment.returnId),
          ),
        'An exchange slip names its return, and only an exchange slip does',
      )
      .refine((payments) => {
        const slips = payments.flatMap((payment) => (payment.returnId ? [payment.returnId] : []));
        return new Set(slips).size === slips.length;
      }, 'An exchange slip is entered once')
      .refine(
        (payments) =>
          payments.filter((payment) => payment.method !== 'EXCHANGE').length <=
          SALE_PAYMENT_METHODS.length,
        'Too many payments',
      )
      .refine(
        (payments) => payments.filter((payment) => payment.method === 'CASH').length <= 1,
        'Cash is entered once',
      )
      .refine(
        (payments) => payments.filter((payment) => payment.method === 'CREDIT').length <= 1,
        'Credit is entered once',
      ),
    /** What the customer handed over in cash, when more than the cash part. */
    cashTendered: moneySchema.nullable(),
    /** The total the screen showed; a price changed meanwhile refuses the sale. */
    expectedTotal: moneySchema,
    note,
    /** A manager's approval for a discount beyond the seller's limit. */
    approval: saleApprovalSchema.nullable().optional(),
  })
  .refine(
    (sale) =>
      sale.cashTendered === null || sale.payments.some((payment) => payment.method === 'CASH'),
    { message: 'Cash handed over needs a cash payment', path: ['cashTendered'] },
  )
  .refine((sale) => Boolean(sale.customerId) || sale.payments.every((p) => p.method !== 'CREDIT'), {
    message: 'Choose the customer to sell on credit',
    path: ['customerId'],
  });
export type CreateSaleInput = z.infer<typeof createSaleSchema>;

export const saleSummarySchema = z.object({
  id,
  /** INV-00001, given by the software. */
  number: z.string(),
  location: place,
  status: z.enum(['POSTED', 'VOIDED']),
  cashier: person.nullable(),
  units: z.number().int(),
  firstItem: z.string(),
  lineCount: z.number().int(),
  total: z.string(),
  methods: z.array(z.enum(SALE_PAYMENT_METHODS)),
  /** Who bought it, when known. */
  customer: z.object({ id, code: z.string(), name: z.string() }).nullable(),
  /** Retail, or wholesale for a wholesale customer. */
  priceList: z.enum(PRICE_LISTS),
  createdAt: z.iso.datetime(),
});
export type SaleSummary = z.infer<typeof saleSummarySchema>;
export const salePageSchema = pageSchema(saleSummarySchema);
export type SalePage = z.infer<typeof salePageSchema>;

export const saleQuerySchema = paginationQuerySchema.extend({
  locationId: id.optional(),
  /** Calendar days, inclusive, as YYYY-MM-DD. */
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  /** Number, or part of it. */
  search: z.string().trim().max(40).optional(),
  /** Only this customer's purchases. */
  customerId: id.optional(),
});
export type SaleQuery = z.infer<typeof saleQuerySchema>;

export const saleSchema = saleSummarySchema.extend({
  shiftNumber: z.string(),
  /** Who approved a discount beyond the seller's limit. */
  approvedBy: person.nullable(),
  lines: z.array(
    z.object({
      variantId: id,
      productName: z.string(),
      variantLabel: z.string(),
      sku: z.string(),
      quantity: z.number().int(),
      unitPrice: z.string(),
      /** The list's price; differs from `unitPrice` when a price was typed by hand. */
      listPrice: z.string(),
      discount: z.string(),
      promoDiscount: z.string(),
      /** The promotion's name, when one applied. */
      promotion: z.string().nullable(),
      total: z.string(),
      /** Only for those who see costs. */
      unitCost: z.string().nullable().optional(),
      saleLineId: id,
      /** What the line was really paid, after its part of the bill discount. */
      share: z.string(),
      /** Brought back so far. */
      returned: z.object({ quantity: z.number().int(), value: z.string() }),
    }),
  ),
  /** The buyer's phone and address, for an invoice or challan; for those who see customers. */
  customerContact: z.object({ phone: z.string(), address: z.string().nullable() }).nullable(),
  /** Goods brought back from this sale. */
  returns: z.array(
    z.object({ id, number: z.string(), value: z.string(), createdAt: z.iso.datetime() }),
  ),
  /** Set when the sale was voided. */
  voided: z
    .object({
      at: z.iso.datetime(),
      reason: z.string(),
      by: person.nullable(),
      approvedBy: person.nullable(),
    })
    .nullable(),
  /** Days since the sale, in the shop's time, and whether a return is now late. */
  age: z.object({ days: z.number().int(), lateForReturn: z.boolean() }),
  /** The sale's shift is still open: only then can it be voided. */
  shiftOpen: z.boolean(),
  gross: z.string(),
  promoDiscount: z.string(),
  lineDiscount: z.string(),
  billDiscount: z.string(),
  payments: z.array(
    z.object({
      method: z.enum(SALE_PAYMENT_METHODS),
      amount: z.string(),
      reference: z.string().nullable(),
      /** The exchange slip's return number. */
      returnNumber: z.string().nullable(),
    }),
  ),
  cashTendered: z.string().nullable(),
  change: z.string(),
  /**
   * The customer's account around this sale: what they owed before it, what
   * this bill added on credit, and what they owed after. Fixed when the sale
   * was made, so a reprint shows the same; `null` without a customer, or for
   * sales made before this was kept.
   */
  customerDue: z
    .object({ before: z.string(), thisBill: z.string(), after: z.string() })
    .nullable(),
  note: z.string().nullable(),
  /** Total less what the goods cost; only for those who see costs, `null` while a cost is unknown. */
  profit: z.string().nullable().optional(),
});
export type Sale = z.infer<typeof saleSchema>;

// Sales settings

export const salesSettingsSchema = z.object({
  /** Printed at the foot of every receipt, such as the exchange rules. */
  receiptFooter: z.string().trim().max(300),
  /** A closed drawer off by more than this is marked in the day summary. `null`: never. */
  cashAlert: moneySchema.nullable().default(null),
  /** Days after a sale a cashier may take goods back; later only a manager, with a reason. `null`: no limit. */
  returnDays: z.number().int().min(0).max(365).nullable().default(7),
});
export type SalesSettings = z.infer<typeof salesSettingsSchema>;
export const DEFAULT_SALES_SETTINGS: SalesSettings = {
  receiptFooter: '',
  cashAlert: null,
  returnDays: 7,
};

// One day at the stores

export const daySummaryQuerySchema = z.object({
  /** YYYY-MM-DD, in the shop's own time. */
  date: z.iso.date(),
  locationId: id.optional(),
});
export type DaySummaryQuery = z.infer<typeof daySummaryQuerySchema>;

const dayFigures = z.object({
  count: z.number().int(),
  total: z.string(),
  discount: z.string(),
  byMethod: z.array(z.object({ method: z.enum(SALE_PAYMENT_METHODS), amount: z.string() })),
  /** Paid by customers toward what they owe, by method. */
  collected: z.array(z.object({ method: z.enum(MONEY_METHODS), amount: z.string() })),
  /** Goods brought back that day: how many returns and what they were worth. */
  returns: z.object({ count: z.number().int(), value: z.string() }),
  /** Paid back for returns, by method. */
  refunded: z.array(z.object({ method: z.enum(MONEY_METHODS), amount: z.string() })),
  /** Only for those who see costs; `null` while a cost is unknown. */
  profit: z.string().nullable().optional(),
});
export type DayFigures = z.infer<typeof dayFigures>;

export const daySummarySchema = z.object({
  date: z.string(),
  cashAlert: z.string().nullable(),
  totals: dayFigures,
  stores: z.array(
    dayFigures.extend({
      location: place,
      shifts: z.array(
        z.object({
          id,
          number: z.string(),
          openedBy: person.nullable(),
          openedAt: z.iso.datetime(),
          closedAt: z.iso.datetime().nullable(),
          expectedCash: z.string(),
          countedCash: z.string().nullable(),
          difference: z.string().nullable(),
          /** Off by more than the alert amount. */
          flagged: z.boolean(),
        }),
      ),
    }),
  ),
});
export type DaySummary = z.infer<typeof daySummarySchema>;

// Promotions

/** The best promotion for an item: on the product, else its category or that category's parent. */
export function bestPromotion<
  T extends { percent: string; productId: string | null; categoryId: string | null },
>(promotions: T[], product: { id: string; categoryIds: string[] }): T | null {
  return promotions
    .filter(
      (promotion) =>
        (promotion.productId === null && promotion.categoryId === null) ||
        promotion.productId === product.id ||
        (promotion.categoryId !== null && product.categoryIds.includes(promotion.categoryId)),
    )
    .reduce<T | null>(
      (best, promotion) =>
        best === null || compareMoney(promotion.percent, best.percent) > 0 ? promotion : best,
      null,
    );
}

export const PROMOTION_STATES = ['running', 'upcoming', 'ended'] as const;
export type PromotionState = (typeof PROMOTION_STATES)[number];

export const createPromotionSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    percent: z
      .string()
      .trim()
      .regex(/^\d{1,2}(\.\d{1,2})?$/, 'Enter a share such as 10 or 12.5')
      .refine((value) => Number(value) > 0 && Number(value) <= 90, 'Between 0 and 90'),
    startsOn: z.iso.date(),
    endsOn: z.iso.date(),
    productId: id.nullable(),
    categoryId: id.nullable(),
    locationId: id.nullable(),
  })
  .refine((input) => input.startsOn <= input.endsOn, {
    message: 'The last day comes after the first',
    path: ['endsOn'],
  })
  .refine((input) => !(input.productId && input.categoryId), {
    message: 'A product or a category, not both',
    path: ['categoryId'],
  });
export type CreatePromotionInput = z.infer<typeof createPromotionSchema>;

export const promotionSchema = z.object({
  id,
  name: z.string(),
  percent: z.string(),
  startsOn: z.string(),
  endsOn: z.string(),
  product: z.object({ id, name: z.string() }).nullable(),
  category: z.object({ id, name: z.string() }).nullable(),
  location: place.nullable(),
  state: z.enum(PROMOTION_STATES),
  endedAt: z.iso.datetime().nullable(),
  createdBy: person.nullable(),
  /** Sale lines it has taken money off. */
  used: z.number().int(),
});
export type Promotion = z.infer<typeof promotionSchema>;
export const promotionListSchema = z.object({ promotions: z.array(promotionSchema) });
export type PromotionList = z.infer<typeof promotionListSchema>;
