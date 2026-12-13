import { z } from 'zod';
import { paginationQuerySchema, pageSchema } from './pagination.js';

const id = z.uuid();
const person = z.object({ id, fullName: z.string() });

export const STOCK_COUNT_STATUSES = ['OPEN', 'SUBMITTED', 'CANCELLED'] as const;
export type StockCountStatus = (typeof STOCK_COUNT_STATUSES)[number];

/** Items one count may hold; a store's whole range fits well within it. */
export const MAX_COUNT_LINES = 5000;

export const startStockCountSchema = z.object({
  locationId: id,
  note: z.string().trim().max(500).nullable(),
});
export type StartStockCountInput = z.infer<typeof startStockCountSchema>;

/** One scan adds to what was counted, so several people can count together. */
export const scanStockCountSchema = z.object({
  variantId: id,
  add: z.number().int().min(1).max(10_000).default(1),
});
export type ScanStockCountInput = z.infer<typeof scanStockCountSchema>;

/** Corrects a count by hand: the number is what is there, not a change. */
export const setCountedSchema = z.object({
  countedQty: z.number().int().min(0).max(1_000_000),
});
export type SetCountedInput = z.infer<typeof setCountedSchema>;

export const submitStockCountSchema = z.object({
  /**
   * Treat every item the location holds but nobody counted as none there.
   * For a full count only: on a partial count it would wipe stock out.
   */
  zeroUncounted: z.boolean(),
});
export type SubmitStockCountInput = z.infer<typeof submitStockCountSchema>;

export const stockCountSummarySchema = z.object({
  id,
  /** CNT-00001, given by the software. */
  number: z.string(),
  location: z.object({ id, code: z.string(), name: z.string() }),
  status: z.enum(STOCK_COUNT_STATUSES),
  note: z.string().nullable(),
  itemCount: z.number().int(),
  unitsCounted: z.number().int(),
  startedBy: person.nullable(),
  startedAt: z.iso.datetime(),
  submittedBy: person.nullable(),
  submittedAt: z.iso.datetime().nullable(),
  /** The adjustment its differences became; `null` if none or not submitted. */
  adjustment: z
    .object({ id, number: z.string(), status: z.enum(['PENDING', 'APPROVED', 'REJECTED']) })
    .nullable(),
});
export type StockCountSummary = z.infer<typeof stockCountSummarySchema>;
export const stockCountPageSchema = pageSchema(stockCountSummarySchema);
export type StockCountPage = z.infer<typeof stockCountPageSchema>;

export const stockCountQuerySchema = paginationQuerySchema.extend({
  status: z.enum(STOCK_COUNT_STATUSES).optional(),
  locationId: id.optional(),
});
export type StockCountQuery = z.infer<typeof stockCountQuerySchema>;

export const stockCountLineSchema = z.object({
  variantId: id,
  productName: z.string(),
  variantLabel: z.string(),
  sku: z.string(),
  barcode: z.string().nullable(),
  countedQty: z.number().int(),
  /**
   * What the system holds: now, while the count is open; at submission once
   * submitted.
   */
  expectedQty: z.number().int(),
  /** Counted less expected. */
  difference: z.number().int(),
});
export type StockCountLine = z.infer<typeof stockCountLineSchema>;

export const stockCountSchema = stockCountSummarySchema.extend({
  items: z.array(stockCountLineSchema),
  /** Open counts only: what the location holds that nobody has counted yet. */
  uncounted: z.object({ lines: z.number().int(), units: z.number().int() }).nullable(),
  /** What this user may do with it now. */
  canEdit: z.boolean(),
});
export type StockCount = z.infer<typeof stockCountSchema>;
