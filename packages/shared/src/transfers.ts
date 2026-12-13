import { z } from 'zod';
import { importIssueSchema } from './catalog-import.js';
import { paginationQuerySchema, pageSchema } from './pagination.js';

const id = z.uuid();

/** Every kind of spreadsheet that goes in or out, kept in one history. */
export const DATA_TRANSFER_KINDS = [
  'PRODUCTS_NEW',
  'PRODUCTS_UPDATE',
  'OPENING_STOCK',
  'COUNT_SHEET_IN',
  'CATALOGUE',
  'PRICE_LIST',
  'COUNT_SHEET_OUT',
  'SALES_REPORT',
  'CUSTOMER_BALANCES',
  'SUPPLIER_BALANCES',
] as const;
export type DataTransferKind = (typeof DATA_TRANSFER_KINDS)[number];

export const dataTransferSchema = z.object({
  id,
  direction: z.enum(['IMPORT', 'EXPORT']),
  kind: z.enum(DATA_TRANSFER_KINDS),
  fileName: z.string(),
  /** Rows read or written, titles not counted. */
  rows: z.number().int(),
  user: z.object({ id, fullName: z.string() }).nullable(),
  location: z.object({ id, name: z.string() }).nullable(),
  createdAt: z.iso.datetime(),
});
export type DataTransfer = z.infer<typeof dataTransferSchema>;
export const dataTransferPageSchema = pageSchema(dataTransferSchema);
export type DataTransferPage = z.infer<typeof dataTransferPageSchema>;
export const dataTransferQuerySchema = paginationQuerySchema;
export type DataTransferQuery = z.infer<typeof dataTransferQuerySchema>;

// Updating products from a sheet

export const PRODUCT_UPDATE_FIELDS = ['retailPrice', 'wholesalePrice', 'barcode'] as const;
export type ProductUpdateField = (typeof PRODUCT_UPDATE_FIELDS)[number];

export const productUpdatePreviewSchema = z.object({
  rows: z.number().int(),
  /** Variants that would change. */
  variants: z.number().int(),
  /** The first changes, as "from → to". */
  changes: z.array(
    z.object({
      sku: z.string(),
      productName: z.string(),
      variantLabel: z.string(),
      field: z.enum(PRODUCT_UPDATE_FIELDS),
      from: z.string().nullable(),
      to: z.string().nullable(),
    }),
  ),
  changeCount: z.number().int(),
  issues: z.array(importIssueSchema),
  issueCount: z.number().int(),
  ignoredColumns: z.array(z.string()),
  /** Price changes need the permission to change prices. */
  changesPrices: z.boolean(),
});
export type ProductUpdatePreview = z.infer<typeof productUpdatePreviewSchema>;

export const productUpdateResultSchema = z.object({
  variants: z.number().int(),
  prices: z.number().int(),
  barcodes: z.number().int(),
});
export type ProductUpdateResult = z.infer<typeof productUpdateResultSchema>;

// Stock from a sheet

/** A sheet of one location's items, for opening stock or counting. */
export const itemSheetQuerySchema = z.object({ locationId: id });
export type ItemSheetQuery = z.infer<typeof itemSheetQuerySchema>;

/** What an opening stock sheet would enter. Nothing is saved to produce it. */
export const openingSheetPreviewSchema = z.object({
  lines: z.number().int(),
  units: z.number().int(),
  /** Lines with a cost; the others enter without one. */
  costedLines: z.number().int(),
  /** The first lines, as they would be entered. */
  examples: z.array(
    z.object({
      sku: z.string(),
      productName: z.string(),
      variantLabel: z.string(),
      quantity: z.number().int(),
      unitCost: z.string().nullable(),
    }),
  ),
  issues: z.array(importIssueSchema),
  issueCount: z.number().int(),
});
export type OpeningSheetPreview = z.infer<typeof openingSheetPreviewSchema>;

/** A counted sheet: applied whole, or not at all when anything is wrong. */
export const countSheetResultSchema = z.object({
  applied: z.boolean(),
  lines: z.number().int(),
  issues: z.array(importIssueSchema),
  issueCount: z.number().int(),
});
export type CountSheetResult = z.infer<typeof countSheetResultSchema>;
