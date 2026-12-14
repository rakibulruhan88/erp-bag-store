import { z } from 'zod';
import { isZeroMoney, moneySchema, toLatinDigits } from './money.js';
import { pageSchema, paginationQuerySchema } from './pagination.js';
import { MONEY_METHODS } from './sales.js';
import { agedBalanceSchema } from './wholesale.js';

const id = z.uuid();
const person = z.object({ id, fullName: z.string() });
const place = z.object({ id, code: z.string(), name: z.string() });
const note = z.string().trim().max(500).nullable();

// Phone numbers

const BD_MOBILE = /^01[3-9]\d{8}$/;

/**
 * A Bangladeshi mobile number in its one stored form, 01XXXXXXXXX, from the
 * ways people write it: with spaces or dashes, with +880 or 880 in front.
 * `null` when it is not a mobile number.
 */
export function normalizeBdPhone(input: string): string | null {
  const digits = toLatinDigits(input)
    .replace(/[\s\-().]/g, '')
    .replace(/^\+/, '');
  const local = digits.startsWith('880') ? `0${digits.slice(3)}` : digits;
  return BD_MOBILE.test(local) ? local : null;
}

const phoneSchema = z
  .string()
  .trim()
  .max(20)
  .transform((value, context) => {
    const phone = normalizeBdPhone(value);
    if (!phone) {
      context.addIssue({ code: 'custom', message: 'Enter a mobile number such as 01712345678' });
      return z.NEVER;
    }
    return phone;
  });

// Customers

export const CUSTOMER_KINDS = ['RETAIL', 'WHOLESALE'] as const;
export type CustomerKind = (typeof CUSTOMER_KINDS)[number];

const customerFields = {
  name: z.string().trim().min(1, 'Enter a name').max(80),
  phone: phoneSchema,
  address: z.string().trim().max(200).nullable(),
  note,
  kind: z.enum(CUSTOMER_KINDS),
  /**
   * The most they may owe; `null`: no limit; left out: unchanged (none for a
   * new customer). Changing it needs `credit.limit`.
   */
  creditLimit: moneySchema.nullable().optional(),
  /** Days they have to pay what they buy on credit; `null`: not set; left out: unchanged. */
  creditDays: z.number().int().min(0).max(365).nullable().optional(),
};

export const createCustomerSchema = z.object({
  ...customerFields,
  /** What they owed before this software, from the paper books. */
  openingBalance: moneySchema,
});
export type CreateCustomerInput = z.infer<typeof createCustomerSchema>;
export type CreateCustomerForm = z.input<typeof createCustomerSchema>;

export const updateCustomerSchema = z.object({ ...customerFields, isActive: z.boolean() });
export type UpdateCustomerInput = z.infer<typeof updateCustomerSchema>;

export const customerSummarySchema = z.object({
  id,
  /** CUS-00001, given by the software. */
  code: z.string(),
  name: z.string(),
  phone: z.string(),
  kind: z.enum(CUSTOMER_KINDS),
  isActive: z.boolean(),
  /** What they owe now; negative never happens (a payment cannot exceed it). */
  balance: z.string(),
  /** The most they may owe; `null`: no limit. */
  creditLimit: z.string().nullable(),
  /** When they last bought or paid. */
  lastActivityAt: z.iso.datetime().nullable(),
});
export type CustomerSummary = z.infer<typeof customerSummarySchema>;
export const customerPageSchema = pageSchema(customerSummarySchema).extend({
  /** Everything owed by the customers this list could show, all pages together. */
  owedTotal: z.string(),
});
export type CustomerPage = z.infer<typeof customerPageSchema>;

export const customerQuerySchema = paginationQuerySchema.extend({
  /** Name, code, the full number, or its last four digits. */
  search: z.string().trim().max(40).optional(),
  /** `owing`: only those who owe something, most owed first. */
  filter: z.enum(['all', 'owing', 'inactive']).default('all'),
  /** Only retail or only wholesale customers. */
  kind: z.enum(CUSTOMER_KINDS).optional(),
});
export type CustomerQuery = z.infer<typeof customerQuerySchema>;

export const customerSchema = customerSummarySchema.extend({
  address: z.string().nullable(),
  note: z.string().nullable(),
  createdAt: z.iso.datetime(),
  createdBy: person.nullable(),
  purchases: z.object({ count: z.number().int(), total: z.string() }),
  /** What they paid toward their balance, all time (voided payments left out). */
  paidTotal: z.string(),
  /** Set when this record was a duplicate, merged into another customer. */
  mergedInto: z.object({ id, code: z.string(), name: z.string() }).nullable(),
  creditDays: z.number().int().nullable(),
  /** What they owe, split by how old it is. */
  aging: agedBalanceSchema,
});
export type Customer = z.infer<typeof customerSchema>;

// The ledger: what they owe, entry by entry

export const CUSTOMER_ENTRY_KINDS = [
  'OPENING',
  'SALE',
  'PAYMENT',
  /** Goods brought back, taken off what they owe. */
  'RETURN',
  'SALE_VOID',
  'PAYMENT_VOID',
  /** A duplicate record's balance moved in or out. */
  'MERGE',
] as const;
export type CustomerEntryKind = (typeof CUSTOMER_ENTRY_KINDS)[number];

export const customerLedgerEntrySchema = z.object({
  id,
  kind: z.enum(CUSTOMER_ENTRY_KINDS),
  /** Positive: owed more. Negative: owed less. */
  amount: z.string(),
  /** What they owed after this entry. */
  balanceAfter: z.string(),
  at: z.iso.datetime(),
  by: person.nullable(),
  location: place.nullable(),
  sale: z.object({ id, number: z.string() }).nullable(),
  payment: z
    .object({ id, number: z.string(), method: z.enum(MONEY_METHODS), voided: z.boolean() })
    .nullable(),
  return: z.object({ id, number: z.string() }).nullable(),
  /** For a merge: the other record of the same customer. */
  other: z.object({ id, code: z.string(), name: z.string() }).nullable(),
  note: z.string().nullable(),
});
export type CustomerLedgerEntry = z.infer<typeof customerLedgerEntrySchema>;
export const customerLedgerPageSchema = pageSchema(customerLedgerEntrySchema);
export type CustomerLedgerPage = z.infer<typeof customerLedgerPageSchema>;

/** What the customer screens need besides the customer: where payments can be taken, and the shop's name. */
export const customerContextSchema = z.object({
  /** Stores where this user may take a customer's payment. */
  collectAt: z.array(place),
  /** The business's name for reminder messages; empty when not set. */
  shop: z.string(),
});
export type CustomerContext = z.infer<typeof customerContextSchema>;

// Payments toward what is owed

export const collectPaymentSchema = z.object({
  /** Made once per payment by the screen; sending it twice records it once. */
  idempotencyKey: id,
  locationId: id,
  method: z.enum(MONEY_METHODS),
  amount: moneySchema.refine((value) => !isZeroMoney(value), 'Enter an amount above zero'),
  /** A transaction number for bKash, card and the like. */
  reference: z.string().trim().max(60).nullable(),
  note,
});
export type CollectPaymentInput = z.infer<typeof collectPaymentSchema>;

export const customerPaymentSchema = z.object({
  id,
  /** CPY-00001, given by the software. */
  number: z.string(),
  customer: z.object({ id, code: z.string(), name: z.string() }),
  location: place,
  method: z.enum(MONEY_METHODS),
  amount: z.string(),
  reference: z.string().nullable(),
  note: z.string().nullable(),
  receivedBy: person.nullable(),
  at: z.iso.datetime(),
  /** What they owed just before this payment. */
  balanceBefore: z.string(),
  /** What they still owe after this payment. */
  balanceAfter: z.string(),
  /** Set when the payment was voided: it no longer counts. */
  voided: z.object({ at: z.iso.datetime(), reason: z.string(), by: person.nullable() }).nullable(),
});
export type CustomerPayment = z.infer<typeof customerPaymentSchema>;
