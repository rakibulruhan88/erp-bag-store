import { z } from 'zod';
import { mediaFileSchema, mediaIdsSchema } from './media.js';
import { compareMoney, isZeroMoney, moneySchema } from './money.js';
import { paginationQuerySchema, pageSchema } from './pagination.js';

const id = z.uuid();

/** What a printed barcode may contain: what a Code 128 label and a scanner both handle. */
export const BARCODE_PATTERN = /^[A-Za-z0-9-]{4,32}$/;
/**
 * The shape of the SKUs the software makes (P00001-01). A barcode of that
 * shape could one day equal a SKU, and a scan would then find two items.
 */
export const SKU_PATTERN = /^P\d+-\d+$/i;

/** What a label's barcode encodes: the maker's barcode if there is one, else our SKU. */
export const scanCodeOf = (variant: { sku: string; barcode: string | null }): string =>
  variant.barcode ?? variant.sku;
const name = z.string().trim().min(1).max(100);

// Master data

export const categorySchema = z.object({
  id,
  /** `null` for a top-level category. Sub-categories go one level deep. */
  parentId: id.nullable(),
  name: z.string(),
  description: z.string().nullable(),
  image: mediaFileSchema.nullable(),
  isActive: z.boolean(),
  /** Products in the category and, for a top-level one, in its sub-categories. */
  productCount: z.number().int().nonnegative(),
});
export type Category = z.infer<typeof categorySchema>;
export const categoryListSchema = z.object({ categories: z.array(categorySchema) });

export const saveCategorySchema = z.object({
  name,
  parentId: id.nullable(),
  isActive: z.boolean(),
  description: z.string().trim().max(2000).nullable().default(null),
  /** A picture from the media library. */
  imageId: id.nullable().default(null),
});

/** Products to put in a category. Each leaves the category it was in. */
export const moveProductsSchema = z.object({
  productIds: z
    .array(id)
    .min(1)
    .max(200)
    .refine((ids) => new Set(ids).size === ids.length, 'The same product is listed twice'),
});
export type MoveProductsInput = z.infer<typeof moveProductsSchema>;
export type SaveCategoryInput = z.infer<typeof saveCategorySchema>;

export const brandSchema = z.object({
  id,
  name: z.string(),
  isActive: z.boolean(),
  productCount: z.number().int().nonnegative(),
});
export type Brand = z.infer<typeof brandSchema>;
export const brandListSchema = z.object({ brands: z.array(brandSchema) });

export const saveBrandSchema = z.object({ name, isActive: z.boolean() });
export type SaveBrandInput = z.infer<typeof saveBrandSchema>;

/** What makes one variant of a product different from another. */
export const ATTRIBUTE_KINDS = ['COLOR', 'SIZE', 'MATERIAL'] as const;
export type AttributeKind = (typeof ATTRIBUTE_KINDS)[number];

export const attributeValueSchema = z.object({
  id,
  kind: z.enum(ATTRIBUTE_KINDS),
  name: z.string(),
  isActive: z.boolean(),
});
export type AttributeValue = z.infer<typeof attributeValueSchema>;
export const attributeListSchema = z.object({ attributes: z.array(attributeValueSchema) });

export const createAttributeSchema = z.object({ kind: z.enum(ATTRIBUTE_KINDS), name });
export type CreateAttributeInput = z.infer<typeof createAttributeSchema>;
export const updateAttributeSchema = z.object({ name, isActive: z.boolean() });
export type UpdateAttributeInput = z.infer<typeof updateAttributeSchema>;

// Products

const retailPrice = moneySchema.refine((value) => !isZeroMoney(value), {
  message: 'The selling price cannot be zero',
});

const prices = z
  .object({
    retailPrice,
    /** Leave out for a product that is never sold wholesale. */
    wholesalePrice: moneySchema.nullable(),
  })
  .refine(
    (value) =>
      value.wholesalePrice === null || compareMoney(value.wholesalePrice, value.retailPrice) <= 0,
    { message: 'The wholesale price cannot be above the retail price', path: ['wholesalePrice'] },
  );

const variantOptions = z.object({
  colorId: id.nullable(),
  sizeId: id.nullable(),
  materialId: id.nullable(),
  /**
   * A barcode already printed on the item by its maker. Without one, the
   * label carries the SKU as a Code 128 barcode, so scanning works either way.
   */
  barcode: z
    .string()
    .trim()
    .regex(BARCODE_PATTERN, 'A barcode is 4 to 32 letters, digits or dashes')
    .refine((value) => !SKU_PATTERN.test(value), {
      message: 'A barcode cannot look like one of our SKUs',
    })
    .nullable(),
});

export const newVariantSchema = variantOptions.and(prices);
export type NewVariantInput = z.infer<typeof newVariantSchema>;

const productFields = z.object({
  name: z.string().trim().min(2).max(150),
  description: z.string().trim().max(2000).nullable(),
  categoryId: id,
  brandId: id.nullable(),
});

export const createProductSchema = productFields.extend({
  variants: z.array(newVariantSchema).min(1, 'A product needs at least one variant').max(200),
  /** Pictures and videos already uploaded, in display order. */
  mediaIds: mediaIdsSchema.default([]),
});
export type CreateProductInput = z.infer<typeof createProductSchema>;

export const updateProductSchema = productFields.extend({ isActive: z.boolean() });
export type UpdateProductInput = z.infer<typeof updateProductSchema>;

export const updateVariantSchema = variantOptions.extend({ isActive: z.boolean() });
export type UpdateVariantInput = z.infer<typeof updateVariantSchema>;

/**
 * A product as its edit page shows it, saved in one step: details, pictures,
 * the variants it already has and any new ones. Prices of existing variants
 * are not part of it; they change through `changeProductPricesSchema`.
 */
export const saveProductSchema = productFields.extend({
  isActive: z.boolean(),
  mediaIds: mediaIdsSchema,
  /** Variants the product already has, as they should now be. */
  variants: z.array(updateVariantSchema.extend({ id })).max(200),
  /** Variants to add. */
  newVariants: z.array(newVariantSchema).max(200),
});
export type SaveProductInput = z.infer<typeof saveProductSchema>;

/** New selling prices for several variants of one product, changed together or not at all. */
export const changeProductPricesSchema = z.object({
  reason: z.string().trim().max(200).nullable(),
  prices: z
    .array(prices.and(z.object({ variantId: id })))
    .min(1)
    .max(200)
    .refine(
      (list) => new Set(list.map((item) => item.variantId)).size === list.length,
      'The same variant is listed twice',
    ),
});
export type ChangeProductPricesInput = z.infer<typeof changeProductPricesSchema>;

export const changePricesSchema = prices.and(
  z.object({ reason: z.string().trim().max(200).nullable() }),
);
export type ChangePricesInput = z.infer<typeof changePricesSchema>;

const option = z.object({ id, name: z.string() }).nullable();

export const variantSchema = z.object({
  id,
  sku: z.string(),
  barcode: z.string().nullable(),
  color: option,
  size: option,
  material: option,
  retailPrice: z.string(),
  wholesalePrice: z.string().nullable(),
  /** The lowest it may be sold at without a manager's approval; `null`: no floor. */
  minPrice: z.string().nullable(),
  /** Wholesale quantity steps, fewest pieces first. */
  tiers: z.array(z.object({ minQuantity: z.number().int(), price: z.string() })),
  isActive: z.boolean(),
});
export type Variant = z.infer<typeof variantSchema>;

/** Sets or clears an item's lowest selling price; recorded in the price history. */
export const setMinPriceSchema = z.object({
  minPrice: moneySchema.nullable(),
  reason: z.string().trim().max(200).nullable(),
});
export type SetMinPriceInput = z.infer<typeof setMinPriceSchema>;

const productSummary = z.object({
  id,
  code: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  category: z.object({ id, name: z.string(), parentName: z.string().nullable() }),
  brand: z.object({ id, name: z.string() }).nullable(),
  isActive: z.boolean(),
});

/** A row of the product list: enough to recognise a product, not every variant. */
export const productListItemSchema = productSummary.extend({
  variantCount: z.number().int().nonnegative(),
  /** Lowest and highest retail price among the active variants. */
  minPrice: z.string().nullable(),
  maxPrice: z.string().nullable(),
  /** The first picture or video, shown beside the name. */
  cover: mediaFileSchema.nullable(),
});
export type ProductListItem = z.infer<typeof productListItemSchema>;
export const productPageSchema = pageSchema(productListItemSchema);
export type ProductPage = z.infer<typeof productPageSchema>;

export const productSchema = productSummary.extend({
  variants: z.array(variantSchema),
  media: z.array(mediaFileSchema),
});
export type Product = z.infer<typeof productSchema>;

export const PRODUCT_STATUSES = ['all', 'active', 'inactive'] as const;

export const productListQuerySchema = paginationQuerySchema.extend({
  /** Product name or code, or a variant's SKU or barcode. */
  search: z.string().trim().max(100).optional(),
  categoryId: id.optional(),
  brandId: id.optional(),
  status: z.enum(PRODUCT_STATUSES).default('active'),
  /**
   * `missing`: an active variant has no cost yet, so its profit is unknown.
   * Only for those who may see costs.
   */
  cost: z.enum(['missing']).optional(),
});
export type ProductListQuery = z.infer<typeof productListQuerySchema>;

/** What a scanner or a quick search at the counter gets back. */
export const variantSearchQuerySchema = z.object({
  q: z.string().trim().min(1).max(100),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type VariantSearchQuery = z.infer<typeof variantSearchQuerySchema>;

export const variantSearchHitSchema = variantSchema.extend({
  product: z.object({
    id,
    code: z.string(),
    name: z.string(),
    /** Its category and that category's parent, for promotions on either. */
    categoryIds: z.array(id),
  }),
});
export type VariantSearchHit = z.infer<typeof variantSearchHitSchema>;
export const variantSearchResultSchema = z.object({ variants: z.array(variantSearchHitSchema) });

export const PRICE_KINDS = ['RETAIL', 'WHOLESALE', 'MINIMUM'] as const;

export const priceChangeSchema = z.object({
  id,
  kind: z.enum(PRICE_KINDS),
  /** `null` for the first price a variant was given. */
  oldPrice: z.string().nullable(),
  newPrice: z.string().nullable(),
  reason: z.string().nullable(),
  changedBy: z.object({ id, fullName: z.string() }).nullable(),
  changedAt: z.string(),
});
export type PriceChange = z.infer<typeof priceChangeSchema>;
export const priceHistorySchema = z.object({ changes: z.array(priceChangeSchema) });

/** "Black / Large / Leather", from whichever options a variant has. */
type Named = { id?: string; name: string } | null;

export function variantLabel(variant: { color: Named; size: Named; material: Named }): string {
  return [variant.color, variant.size, variant.material]
    .flatMap((value) => (value ? [value.name] : []))
    .join(' / ');
}
