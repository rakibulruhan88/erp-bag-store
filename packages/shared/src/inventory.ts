import { z } from 'zod';
import { paginationQuerySchema, pageSchema } from './pagination.js';

const id = z.uuid();

/** Kinds of location that hold stock. The head office holds none. */
export const STOCK_LOCATION_TYPES = ['WAREHOUSE', 'FACTORY', 'STORE'] as const;

export const MOVEMENT_KINDS = [
  'OPENING',
  'ADJUSTMENT',
  'PURCHASE',
  'PURCHASE_RETURN',
  'PRODUCTION',
  'SALE',
  'SALE_RETURN',
  /** A sale voided: its goods are back on the shelf. */
  'SALE_VOID',
  'TRANSFER_OUT',
  'TRANSFER_IN',
  /** Goods received, taken back out when the receipt was voided. */
  'RECEIPT_VOID',
  /** Goods returned to a supplier, put back when the return was voided. */
  'RETURN_VOID',
  /** Finished goods from the factory, taken back out when the receipt was voided. */
  'PRODUCTION_VOID',
] as const;
export type MovementKind = (typeof MOVEMENT_KINDS)[number];

/** A unit cost as a decimal string, up to four decimal places. */
export const unitCostSchema = z
  .string()
  .trim()
  .regex(/^\d{1,13}(\.\d{1,4})?$/, 'A cost is a number with at most four decimal places');

const quantity = z.number().int().min(-1_000_000).max(1_000_000);

export const stockLocationSchema = z.object({
  id,
  code: z.string(),
  name: z.string(),
  type: z.enum(STOCK_LOCATION_TYPES),
});
export type StockLocation = z.infer<typeof stockLocationSchema>;

// Levels

export const LEVEL_STATUSES = ['all', 'low', 'out'] as const;

export const stockLevelQuerySchema = paginationQuerySchema.extend({
  /** One location; all stock-holding locations when left out. */
  locationId: id.optional(),
  /** Product name or code, or a variant's SKU or barcode. */
  search: z.string().trim().max(100).optional(),
  /** `low`: at or below its low-stock level; `out`: none left. */
  status: z.enum(LEVEL_STATUSES).default('all'),
});
export type StockLevelQuery = z.infer<typeof stockLevelQuerySchema>;

export const stockRowSchema = z.object({
  variantId: id,
  productId: id,
  productName: z.string(),
  /** "Black / Large", or empty for a product of one kind. */
  variantLabel: z.string(),
  sku: z.string(),
  /** Quantity at each location, by location id. Missing means none. */
  quantities: z.record(z.string(), z.number().int()),
  /** Low-stock level at each location where one is set. */
  reorderLevels: z.record(z.string(), z.number().int()),
  total: z.number().int(),
});
export type StockRow = z.infer<typeof stockRowSchema>;

/**
 * One row per variant, grouped by product: a page holds whole products and
 * `meta.totalItems` counts products, not variants.
 */
export const stockLevelPageSchema = pageSchema(stockRowSchema).extend({
  locations: z.array(stockLocationSchema),
});
export type StockLevelPage = z.infer<typeof stockLevelPageSchema>;

export const STOCK_QUANTITIES_BATCH = 200;

/** How many of some variants are at one location, for labels and counts. */
export const stockQuantitiesQuerySchema = z.object({
  locationId: id,
  /**
   * Comma-separated variant ids, at most 200: more would not fit in an
   * address. Ask in batches for a longer list.
   */
  variantIds: z
    .string()
    .transform((value) => [
      ...new Set(
        value
          .split(',')
          .map((part) => part.trim())
          .filter(Boolean),
      ),
    ])
    .pipe(z.array(id).min(1).max(STOCK_QUANTITIES_BATCH)),
});
export type StockQuantitiesQuery = z.infer<typeof stockQuantitiesQuerySchema>;

export const stockQuantitiesSchema = z.object({
  /** By variant id; a variant with none here is 0. */
  quantities: z.record(z.string(), z.number().int()),
});
export type StockQuantities = z.infer<typeof stockQuantitiesSchema>;

export const productStockSchema = z.object({
  locations: z.array(stockLocationSchema),
  variants: z.array(
    z.object({
      variantId: id,
      sku: z.string(),
      variantLabel: z.string(),
      quantities: z.record(z.string(), z.number().int()),
      total: z.number().int(),
      /** Only for those who may see costs. */
      avgCost: z.string().nullable().optional(),
    }),
  ),
});
export type ProductStock = z.infer<typeof productStockSchema>;

export const setReorderLevelSchema = z.object({
  reorderLevel: z.number().int().min(0).max(1_000_000).nullable(),
});
export type SetReorderLevelInput = z.infer<typeof setReorderLevelSchema>;

// Movements

export const movementQuerySchema = paginationQuerySchema.extend({
  variantId: id.optional(),
  locationId: id.optional(),
});
export type MovementQuery = z.infer<typeof movementQuerySchema>;

export const movementSchema = z.object({
  id,
  createdAt: z.iso.datetime(),
  kind: z.enum(MOVEMENT_KINDS),
  quantity: z.number().int(),
  qtyAfter: z.number().int(),
  location: z.object({ id, code: z.string(), name: z.string() }),
  variant: z.object({
    id,
    sku: z.string(),
    productName: z.string(),
    variantLabel: z.string(),
  }),
  /** What caused it, with a label to show, such as ADJ-00012. */
  reference: z.object({ type: z.string(), id, label: z.string() }).nullable(),
  by: z.object({ id, fullName: z.string() }).nullable(),
  /** Only for those who may see costs. */
  unitCost: z.string().nullable().optional(),
});
export type Movement = z.infer<typeof movementSchema>;
export const movementPageSchema = pageSchema(movementSchema);
export type MovementPage = z.infer<typeof movementPageSchema>;

// Adjustments

export const ADJUSTMENT_REASONS = [
  'OPENING',
  'DAMAGED',
  'LOST',
  'FOUND',
  'COUNT_CORRECTION',
  'OTHER',
] as const;
export type AdjustmentReason = (typeof ADJUSTMENT_REASONS)[number];
/** Reasons a person can choose; opening stock has its own form. */
export const REQUESTABLE_REASONS = [
  'DAMAGED',
  'LOST',
  'FOUND',
  'COUNT_CORRECTION',
  'OTHER',
] as const;

export const ADJUSTMENT_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'] as const;
export type AdjustmentStatus = (typeof ADJUSTMENT_STATUSES)[number];

export const MAX_DOCUMENT_LINES = 500;

const distinctVariants = <T extends { variantId: string }>(lines: T[]) =>
  new Set(lines.map((line) => line.variantId)).size === lines.length;

export const requestAdjustmentSchema = z.object({
  locationId: id,
  reason: z.enum(REQUESTABLE_REASONS),
  note: z.string().trim().max(500).nullable(),
  lines: z
    .array(
      z.object({
        variantId: id,
        quantity: quantity.refine((value) => value !== 0, 'A change cannot be zero'),
      }),
    )
    .min(1)
    .max(MAX_DOCUMENT_LINES)
    .refine(distinctVariants, 'An item is listed twice'),
});
export type RequestAdjustmentInput = z.infer<typeof requestAdjustmentSchema>;

export const openingStockSchema = z.object({
  locationId: id,
  note: z.string().trim().max(500).nullable(),
  lines: z
    .array(
      z.object({
        variantId: id,
        quantity: z.number().int().min(1).max(1_000_000),
        /** What one unit cost; leave out if not known. */
        unitCost: unitCostSchema.nullable(),
      }),
    )
    .min(1)
    .max(MAX_DOCUMENT_LINES)
    .refine(distinctVariants, 'An item is listed twice'),
});
export type OpeningStockInput = z.infer<typeof openingStockSchema>;

export const decideAdjustmentSchema = z.object({
  note: z.string().trim().max(500).nullable(),
});
export type DecideAdjustmentInput = z.infer<typeof decideAdjustmentSchema>;

export const rejectAdjustmentSchema = z.object({
  note: z.string().trim().min(1, 'Say why it is rejected').max(500),
});
export type RejectAdjustmentInput = z.infer<typeof rejectAdjustmentSchema>;

const person = z.object({ id, fullName: z.string() });

export const adjustmentSummarySchema = z.object({
  id,
  number: z.string(),
  location: z.object({ id, code: z.string(), name: z.string() }),
  reason: z.enum(ADJUSTMENT_REASONS),
  status: z.enum(ADJUSTMENT_STATUSES),
  note: z.string().nullable(),
  lineCount: z.number().int(),
  /** Sum of the changes: positive adds stock overall. */
  netQuantity: z.number().int(),
  requestedBy: person.nullable(),
  requestedAt: z.iso.datetime(),
  decidedBy: person.nullable(),
  decidedAt: z.iso.datetime().nullable(),
});
export type AdjustmentSummary = z.infer<typeof adjustmentSummarySchema>;
export const adjustmentPageSchema = pageSchema(adjustmentSummarySchema);
export type AdjustmentPage = z.infer<typeof adjustmentPageSchema>;

export const adjustmentQuerySchema = paginationQuerySchema.extend({
  status: z.enum(ADJUSTMENT_STATUSES).optional(),
  locationId: id.optional(),
});
export type AdjustmentQuery = z.infer<typeof adjustmentQuerySchema>;

export const adjustmentSchema = adjustmentSummarySchema.extend({
  decisionNote: z.string().nullable(),
  items: z.array(
    z.object({
      variantId: id,
      productName: z.string(),
      variantLabel: z.string(),
      sku: z.string(),
      quantity: z.number().int(),
      /** What the location holds now. */
      onHand: z.number().int(),
      /** Only for those who may see costs. */
      unitCost: z.string().nullable().optional(),
    }),
  ),
  /** What this user may do with it now. */
  canDecide: z.boolean(),
  /** The stock count it came from, if any. */
  stockCount: z.object({ id, number: z.string() }).nullable(),
});
export type Adjustment = z.infer<typeof adjustmentSchema>;

// Stock value

/** What stock is worth: at cost (moving average) and at today's retail price. */
const valueFigures = z.object({
  units: z.number().int(),
  /** Units whose cost is known; the others are left out of cost and profit. */
  costedUnits: z.number().int(),
  costValue: z.string(),
  retailValue: z.string(),
  /** Retail value of the costed units less their cost. */
  potentialProfit: z.string(),
});
export type StockValueFigures = z.infer<typeof valueFigures>;

export const stockValueQuerySchema = z.object({
  /** One location; every stock location when left out. */
  locationId: id.optional(),
});
export type StockValueQuery = z.infer<typeof stockValueQuerySchema>;

export const stockValueSchema = z.object({
  totals: valueFigures,
  byLocation: z.array(
    valueFigures.extend({ location: z.object({ id, code: z.string(), name: z.string() }) }),
  ),
  /** By top-level category: a sub-category counts toward its parent. */
  byCategory: z.array(valueFigures.extend({ categoryId: id, name: z.string() })),
  /**
   * Sent but not yet received: in no location's stock. Costed at the average
   * when sent. Shown only when every location is asked for.
   */
  inTransit: valueFigures.nullable(),
});
export type StockValue = z.infer<typeof stockValueSchema>;

// Reconciliation

export const reconciliationSchema = z.object({
  checkedAt: z.iso.datetime(),
  levels: z.number().int(),
  mismatches: z.array(
    z.object({
      locationCode: z.string(),
      sku: z.string(),
      onHand: z.number().int(),
      ledger: z.number().int(),
    }),
  ),
});
export type Reconciliation = z.infer<typeof reconciliationSchema>;

/** A check that was run and kept: each night, or by hand. */
export const reconciliationRunSchema = z.object({
  id,
  trigger: z.enum(['NIGHTLY', 'MANUAL']),
  ranAt: z.iso.datetime(),
  levels: z.number().int(),
  mismatches: z.number().int(),
});
export type ReconciliationRun = z.infer<typeof reconciliationRunSchema>;
export const reconciliationRunListSchema = z.object({ runs: z.array(reconciliationRunSchema) });
export type ReconciliationRunList = z.infer<typeof reconciliationRunListSchema>;
