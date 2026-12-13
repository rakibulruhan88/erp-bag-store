import { z } from 'zod';
import { MAX_DOCUMENT_LINES } from './inventory.js';
import { paginationQuerySchema, pageSchema } from './pagination.js';

const id = z.uuid();
const person = z.object({ id, fullName: z.string() });
const place = z.object({ id, code: z.string(), name: z.string() });
const note = z.string().trim().max(500).nullable();
const distinct = (lines: Array<{ variantId: string }>) =>
  new Set(lines.map((line) => line.variantId)).size === lines.length;

/**
 * STANDARD: planned, approved, sent and received (warehouse to a store, say).
 * INSTANT: a customer is waiting; one store asks another, which hands the
 * goods over at once. No approval step: the two stores' confirmations suffice.
 */
export const TRANSFER_KINDS = ['STANDARD', 'INSTANT'] as const;
export type TransferKind = (typeof TRANSFER_KINDS)[number];

export const TRANSFER_STATUSES = [
  'REQUESTED',
  'APPROVED',
  'DISPATCHED',
  'RECEIVED',
  'CANCELLED',
] as const;
export type TransferStatus = (typeof TRANSFER_STATUSES)[number];

/** Whether fewer arrived than were sent, and whether a manager has dealt with it. */
export const TRANSFER_DISCREPANCIES = ['NONE', 'OPEN', 'RESOLVED'] as const;
export type TransferDiscrepancy = (typeof TRANSFER_DISCREPANCIES)[number];

/**
 * What became of units sent but not received. WRITTEN_OFF: lost or damaged,
 * no stock comes back. BACK_TO_SOURCE: they never left; they return to the
 * sending place. FOUND_AT_DESTINATION: they arrived after all.
 */
export const TRANSFER_RESOLUTIONS = [
  'WRITTEN_OFF',
  'BACK_TO_SOURCE',
  'FOUND_AT_DESTINATION',
] as const;
export type TransferResolution = (typeof TRANSFER_RESOLUTIONS)[number];

const quantity = z.number().int().min(1).max(1_000_000);

export const createStockTransferSchema = z
  .object({
    kind: z.enum(TRANSFER_KINDS),
    fromLocationId: id,
    toLocationId: id,
    note,
    lines: z
      .array(z.object({ variantId: id, quantity }))
      .min(1)
      .max(MAX_DOCUMENT_LINES)
      .refine(distinct, 'An item is listed twice'),
  })
  .refine((input) => input.fromLocationId !== input.toLocationId, {
    message: 'A transfer goes between two different places',
    path: ['toLocationId'],
  });
export type CreateStockTransferInput = z.infer<typeof createStockTransferSchema>;

/** Counts for every line of the transfer; a zero is allowed for a line. */
const countedLines = z
  .array(z.object({ variantId: id, quantity: z.number().int().min(0).max(1_000_000) }))
  .min(1)
  .max(MAX_DOCUMENT_LINES)
  .refine(distinct, 'An item is listed twice');

/** What the sending place hands over, at most what was asked for. */
export const dispatchTransferSchema = z.object({ lines: countedLines });
export type DispatchTransferInput = z.infer<typeof dispatchTransferSchema>;

/** What arrived, at most what was sent. Less than sent opens a discrepancy. */
export const receiveTransferSchema = z.object({ lines: countedLines, note });
export type ReceiveTransferInput = z.infer<typeof receiveTransferSchema>;

export const cancelTransferSchema = z.object({ reason: z.string().trim().min(3).max(500) });
export type CancelTransferInput = z.infer<typeof cancelTransferSchema>;

export const resolveTransferSchema = z.object({
  resolution: z.enum(TRANSFER_RESOLUTIONS),
  note,
});
export type ResolveTransferInput = z.infer<typeof resolveTransferSchema>;

export const stockTransferSummarySchema = z.object({
  id,
  /** TRF-00001, given by the software. */
  number: z.string(),
  kind: z.enum(TRANSFER_KINDS),
  status: z.enum(TRANSFER_STATUSES),
  discrepancy: z.enum(TRANSFER_DISCREPANCIES),
  from: place,
  to: place,
  lineCount: z.number().int(),
  /** Units asked for. */
  units: z.number().int(),
  /** The first item's name, to recognise the transfer in a list or a notice. */
  firstItem: z.string(),
  requestedAt: z.iso.datetime(),
  requestedBy: person.nullable(),
  /** The latest of the steps taken so far. */
  updatedAt: z.iso.datetime(),
});
export type StockTransferSummary = z.infer<typeof stockTransferSummarySchema>;
export const stockTransferPageSchema = pageSchema(stockTransferSummarySchema);
export type StockTransferPage = z.infer<typeof stockTransferPageSchema>;

export const TRANSFER_VIEWS = ['all', 'action', 'transit', 'discrepancy'] as const;
export type TransferView = (typeof TRANSFER_VIEWS)[number];

export const stockTransferQuerySchema = paginationQuerySchema.extend({
  /** action: waiting on the signed-in user; transit: sent, not yet received. */
  view: z.enum(TRANSFER_VIEWS).default('all'),
  /** Transfers to or from this place. */
  locationId: id.optional(),
  kind: z.enum(TRANSFER_KINDS).optional(),
});
export type StockTransferQuery = z.infer<typeof stockTransferQuerySchema>;

const step = z.object({ at: z.iso.datetime(), by: person.nullable() });

export const stockTransferSchema = stockTransferSummarySchema.extend({
  note: z.string().nullable(),
  lines: z.array(
    z.object({
      variantId: id,
      productName: z.string(),
      variantLabel: z.string(),
      sku: z.string(),
      barcode: z.string().nullable(),
      requested: z.number().int(),
      dispatched: z.number().int().nullable(),
      received: z.number().int().nullable(),
      /** On hand at the sending place now, to see what can be sent. */
      availableAtSource: z.number().int(),
      /** Average cost when sent; only for those who see costs. */
      unitCost: z.string().nullable().optional(),
    }),
  ),
  approved: step.nullable(),
  dispatched: step.nullable(),
  received: step.nullable(),
  receiveNote: z.string().nullable(),
  cancelled: step.extend({ reason: z.string() }).nullable(),
  resolved: step
    .extend({ resolution: z.enum(TRANSFER_RESOLUTIONS), note: z.string().nullable() })
    .nullable(),
  can: z.object({
    approve: z.boolean(),
    dispatch: z.boolean(),
    receive: z.boolean(),
    cancel: z.boolean(),
    resolve: z.boolean(),
  }),
});
export type StockTransfer = z.infer<typeof stockTransferSchema>;

export const transferActionCountSchema = z.object({
  /** Transfers waiting on the signed-in user. */
  count: z.number().int(),
});
export type TransferActionCount = z.infer<typeof transferActionCountSchema>;

/** Pushed to the browser when a transfer changes, to whoever must act next. */
export const transferEventSchema = z.object({
  transferId: id,
  number: z.string(),
  kind: z.enum(TRANSFER_KINDS),
  status: z.enum(TRANSFER_STATUSES),
  discrepancy: z.enum(TRANSFER_DISCREPANCIES),
  from: place,
  to: place,
  firstItem: z.string(),
  units: z.number().int(),
});
export type TransferEvent = z.infer<typeof transferEventSchema>;
