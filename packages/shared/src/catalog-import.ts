import { z } from 'zod';

/** The largest spreadsheet accepted, and the most rows read from it. */
export const IMPORT_MAX_BYTES = 2 * 1024 * 1024;
export const IMPORT_MAX_ROWS = 10_000;

/** What can be wrong with one cell or row of an import file. */
export const IMPORT_ISSUES = [
  'REQUIRED',
  'TOO_LONG',
  'TOO_SHORT',
  'INVALID_PRICE',
  'ZERO_PRICE',
  'WHOLESALE_ABOVE_RETAIL',
  'INVALID_BARCODE',
  'BARCODE_LIKE_SKU',
  'DUPLICATE_BARCODE',
  'BARCODE_TAKEN',
  'DUPLICATE_VARIANT',
  'PRODUCT_EXISTS',
  'CONFLICTING_VALUE',
  'SWITCHED_OFF',
  'TOO_MANY_VARIANTS',
  /** No item has this SKU or barcode. */
  'UNKNOWN_ITEM',
  'DUPLICATE_ITEM',
  'INVALID_QUANTITY',
  'INVALID_COST',
  /** Opening balances: not a Bangladeshi mobile number. */
  'INVALID_PHONE',
  /** The same phone twice in the sheet. */
  'DUPLICATE_PHONE',
  /** A customer with this phone is already in the system. */
  'PHONE_TAKEN',
  'INVALID_AMOUNT',
  'INVALID_DAYS',
  /** Not Retail or Wholesale. */
  'INVALID_TYPE',
] as const;
export type ImportIssueCode = (typeof IMPORT_ISSUES)[number];

export const importIssueSchema = z.object({
  /** The row number as the spreadsheet shows it: the titles are row 1. */
  row: z.number().int(),
  /** The column's title, as in the example file. */
  column: z.string().nullable(),
  issue: z.enum(IMPORT_ISSUES),
  /** What the cell held, shortened. */
  value: z.string().nullable(),
});
export type ImportIssue = z.infer<typeof importIssueSchema>;

/** What an import would do, or why it cannot. Nothing is saved to produce it. */
export const importPreviewSchema = z.object({
  products: z.number().int(),
  variants: z.number().int(),
  /** Names not in the lists yet; importing creates them. */
  toCreate: z.object({
    categories: z.array(z.string()),
    subCategories: z.array(z.string()),
    brands: z.array(z.string()),
    colors: z.array(z.string()),
    sizes: z.array(z.string()),
    materials: z.array(z.string()),
  }),
  /** The first problems found, in row order. */
  issues: z.array(importIssueSchema),
  issueCount: z.number().int(),
  /** Column titles that are not part of the format, and were not read. */
  ignoredColumns: z.array(z.string()),
  /** The first few products, as they would be created. */
  examples: z.array(
    z.object({
      name: z.string(),
      category: z.string(),
      variants: z.number().int(),
      minPrice: z.string(),
      maxPrice: z.string(),
    }),
  ),
});
export type ImportPreview = z.infer<typeof importPreviewSchema>;

export const importResultSchema = z.object({
  products: z.number().int(),
  variants: z.number().int(),
});
export type ImportResult = z.infer<typeof importResultSchema>;
