import { HttpStatus, Injectable } from '@nestjs/common';
import {
  normalizeMoney,
  toOffset,
  toPage,
  type AttributeKind,
  type AuthUser,
  type ChangePricesInput,
  type ChangeProductPricesInput,
  type CreateProductInput,
  type NewVariantInput,
  type PriceChange,
  type Product,
  type ProductListQuery,
  type ProductPage,
  type SaveProductInput,
  type SetProductMediaInput,
  type UpdateProductInput,
  type UpdateVariantInput,
  type Variant,
  type VariantSearchHit,
  type VariantSearchQuery,
  type SetMinPriceInput,
  type SetPriceTiersInput,
  tierProblem,
} from '@bag-erp/shared';
import { rejection } from '../../common/errors/reject.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { MEDIA_SELECT, presentMedia } from '../media/media.presenter.js';
import { CountersService } from './counters.service.js';

const OPTION = { select: { id: true, name: true } } as const;

const VARIANT_SELECT = {
  id: true,
  position: true,
  sku: true,
  barcode: true,
  color: OPTION,
  size: OPTION,
  material: OPTION,
  retailPrice: true,
  wholesalePrice: true,
  minPrice: true,
  isActive: true,
  priceTiers: {
    select: { minQuantity: true, price: true },
    orderBy: { minQuantity: 'asc' },
  },
} satisfies Prisma.ProductVariantSelect;

const SUMMARY_SELECT = {
  id: true,
  code: true,
  name: true,
  description: true,
  isActive: true,
  category: { select: { id: true, name: true, parent: { select: { name: true } } } },
  brand: OPTION,
} satisfies Prisma.ProductSelect;

const MEDIA_IN_ORDER = {
  select: { media: { select: MEDIA_SELECT } },
  orderBy: { position: 'asc' },
} satisfies Prisma.Product$mediaArgs;

const PRODUCT_SELECT = {
  ...SUMMARY_SELECT,
  variants: { select: VARIANT_SELECT, orderBy: { position: 'asc' } },
  media: MEDIA_IN_ORDER,
} satisfies Prisma.ProductSelect;

type VariantRow = Prisma.ProductVariantGetPayload<{ select: typeof VARIANT_SELECT }>;
type SummaryRow = Prisma.ProductGetPayload<{ select: typeof SUMMARY_SELECT }>;
type ProductRow = Prisma.ProductGetPayload<{ select: typeof PRODUCT_SELECT }>;

type Options = Pick<NewVariantInput, 'colorId' | 'sizeId' | 'materialId'>;

const productNotFound = () =>
  rejection(HttpStatus.NOT_FOUND, 'PRODUCT_NOT_FOUND', 'No such product');
const variantNotFound = () =>
  rejection(HttpStatus.NOT_FOUND, 'VARIANT_NOT_FOUND', 'No such variant');
const variantExists = () =>
  rejection(
    HttpStatus.CONFLICT,
    'VARIANT_EXISTS',
    'This product already has a variant with the same colour, size and material',
  );
const barcodeTaken = () =>
  rejection(HttpStatus.CONFLICT, 'BARCODE_TAKEN', 'Another item already has this barcode');

const money = (value: Prisma.Decimal) => value.toFixed(2);
const combinationOf = (options: Options) =>
  [options.colorId, options.sizeId, options.materialId].map((id) => id ?? '-').join('|');
const skuOf = (code: string, position: number) => `${code}-${String(position).padStart(2, '0')}`;

/**
 * Products and their variants. A product is the bag as the business names
 * it; a variant is one colour, size and material of it, and is what carries
 * the SKU, the barcode and the prices.
 *
 * Prices change only through `changePrices()`, which writes the price
 * history. No other method touches a price after the variant exists.
 */
@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly counters: CountersService,
  ) {}

  async list(query: ProductListQuery): Promise<ProductPage> {
    const where: Prisma.ProductWhereInput = {
      AND: [
        query.status === 'all' ? {} : { isActive: query.status === 'active' },
        // A top-level category also shows what sits in its sub-categories.
        query.categoryId
          ? { OR: [{ categoryId: query.categoryId }, { category: { parentId: query.categoryId } }] }
          : {},
        query.brandId ? { brandId: query.brandId } : {},
        query.cost === 'missing' ? { variants: { some: { isActive: true, avgCost: null } } } : {},
        query.search
          ? {
              OR: [
                { name: { contains: query.search, mode: 'insensitive' } },
                { code: { contains: query.search, mode: 'insensitive' } },
                { variants: { some: { sku: { contains: query.search, mode: 'insensitive' } } } },
                { variants: { some: { barcode: query.search } } },
              ],
            }
          : {},
      ],
    };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.product.findMany({
        where,
        select: {
          ...SUMMARY_SELECT,
          variants: { select: { retailPrice: true, isActive: true } },
          media: { ...MEDIA_IN_ORDER, take: 1 },
        },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        ...toOffset(query),
      }),
      this.prisma.product.count({ where }),
    ]);

    return toPage(
      rows.map(({ variants, media, ...row }) => {
        const prices = variants
          .filter((variant) => variant.isActive)
          .map((variant) => variant.retailPrice)
          .sort((a, b) => a.comparedTo(b));
        return {
          ...presentSummary(row),
          variantCount: variants.length,
          minPrice: prices[0] ? money(prices[0]) : null,
          maxPrice: prices.at(-1) ? money(prices.at(-1) as Prisma.Decimal) : null,
          cover: media[0] ? presentMedia(media[0].media) : null,
        };
      }),
      total,
      query,
    );
  }

  async get(id: string): Promise<Product> {
    const row = await this.prisma.product.findUnique({ where: { id }, select: PRODUCT_SELECT });
    if (!row) {
      throw productNotFound();
    }
    return presentProduct(row);
  }

  async create(actor: AuthUser, input: CreateProductInput): Promise<Product> {
    await this.assertDescribable(input, input.variants);
    assertDistinct(input.variants);
    await this.assertBarcodesFree(input.variants.flatMap((variant) => variant.barcode ?? []));
    await this.assertMediaExist(input.mediaIds);

    const row = await this.writing(() =>
      this.prisma.$transaction(async (tx) => {
        const code = `P${String(await this.counters.next('product', tx)).padStart(5, '0')}`;
        const product = await tx.product.create({
          data: {
            code,
            name: input.name,
            description: input.description,
            categoryId: input.categoryId,
            brandId: input.brandId,
            createdById: actor.id,
          },
          select: { id: true },
        });

        for (const [index, variant] of input.variants.entries()) {
          await this.insertVariant(tx, actor, product.id, code, index + 1, variant);
        }
        await tx.productMedia.createMany({ data: inOrder(product.id, input.mediaIds) });

        const created = await tx.product.findUniqueOrThrow({
          where: { id: product.id },
          select: PRODUCT_SELECT,
        });
        await this.audit.record(
          {
            action: 'product.create',
            actorUserId: actor.id,
            entityType: 'product',
            entityId: product.id,
            after: { code, name: input.name, variants: created.variants.map((item) => item.sku) },
          },
          tx,
        );
        return created;
      }),
    );
    return presentProduct(row);
  }

  async update(actor: AuthUser, id: string, input: UpdateProductInput): Promise<Product> {
    const before = await this.prisma.product.findUnique({
      where: { id },
      select: { name: true, description: true, categoryId: true, brandId: true, isActive: true },
    });
    if (!before) {
      throw productNotFound();
    }
    await this.assertDescribable(input, []);

    const row = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.product.update({
        where: { id },
        data: input,
        select: PRODUCT_SELECT,
      });
      await this.audit.record(
        {
          action: 'product.update',
          actorUserId: actor.id,
          entityType: 'product',
          entityId: id,
          before,
          after: input,
        },
        tx,
      );
      return updated;
    });
    return presentProduct(row);
  }

  /**
   * Saves a product the way its edit page shows it, in one step: details,
   * pictures, the variants it has and new ones. Either all of it is saved or
   * none of it. Variants left out of `variants` stay as they are; nothing is
   * ever deleted. Prices of existing variants are not touched here.
   */
  async save(actor: AuthUser, id: string, input: SaveProductInput): Promise<Product> {
    const described = [...input.variants, ...input.newVariants];
    await this.assertDescribable(input, described);
    assertDistinct(described);
    await this.assertMediaExist(input.mediaIds);

    const listed = new Set(input.variants.map((variant) => variant.id));
    const barcodes = described.flatMap((variant) => variant.barcode ?? []);
    if (new Set(barcodes).size !== barcodes.length) {
      throw barcodeTaken();
    }

    const row = await this.writing(() =>
      this.prisma.$transaction(async (tx) => {
        const locked = await tx.$queryRaw<Array<{ code: string }>>`
          SELECT code FROM products WHERE id = ${id}::uuid FOR UPDATE`;
        const code = locked[0]?.code;
        if (!code) {
          throw productNotFound();
        }
        const before = await tx.product.findUniqueOrThrow({
          where: { id },
          select: {
            name: true,
            description: true,
            categoryId: true,
            brandId: true,
            isActive: true,
            media: { select: { mediaId: true }, orderBy: { position: 'asc' } },
            variants: {
              select: {
                id: true,
                position: true,
                colorId: true,
                sizeId: true,
                materialId: true,
                barcode: true,
                isActive: true,
              },
            },
          },
        });
        const known = new Map(before.variants.map((variant) => [variant.id, variant]));
        if (input.variants.some((variant) => !known.has(variant.id))) {
          throw variantNotFound();
        }
        // A variant not on the page still counts when judging "the same twice".
        const unlisted = before.variants.filter((variant) => !listed.has(variant.id));
        const wanted = new Set(described.map(combinationOf));
        if (unlisted.some((variant) => wanted.has(combinationOf(variant)))) {
          throw variantExists();
        }
        if (barcodes.length > 0) {
          const taken = await tx.productVariant.findFirst({
            where: { barcode: { in: barcodes }, id: { notIn: [...listed] } },
            select: { id: true },
          });
          if (taken) {
            throw barcodeTaken();
          }
        }

        const { mediaIds, variants, newVariants, ...details } = input;
        await tx.product.update({ where: { id }, data: details });

        if (before.media.map((item) => item.mediaId).join() !== mediaIds.join()) {
          await tx.productMedia.deleteMany({ where: { productId: id } });
          await tx.productMedia.createMany({ data: inOrder(id, mediaIds) });
        }

        const changed = variants.filter((variant) => {
          const was = known.get(variant.id);
          return (
            was !== undefined &&
            (combinationOf(was) !== combinationOf(variant) ||
              was.barcode !== variant.barcode ||
              was.isActive !== variant.isActive)
          );
        });
        // Barcodes are let go first, so two variants can swap theirs.
        await tx.productVariant.updateMany({
          where: {
            id: {
              in: changed
                .filter((item) => known.get(item.id)?.barcode !== item.barcode)
                .map((item) => item.id),
            },
          },
          data: { barcode: null },
        });
        for (const { id: variantId, ...data } of changed) {
          await tx.productVariant.update({ where: { id: variantId }, data });
        }

        let position = Math.max(0, ...before.variants.map((variant) => variant.position));
        const added: string[] = [];
        for (const variant of newVariants) {
          position += 1;
          added.push((await this.insertVariant(tx, actor, id, code, position, variant)).sku);
        }

        const { media, variants: variantsBefore, ...detailsBefore } = before;
        await this.audit.record(
          {
            action: 'product.save',
            actorUserId: actor.id,
            entityType: 'product',
            entityId: id,
            before: {
              ...detailsBefore,
              mediaIds: media.map((item) => item.mediaId),
              variants: variantsBefore.filter((variant) =>
                changed.some((item) => item.id === variant.id),
              ),
            },
            after: { ...details, mediaIds, variants: changed, addedSkus: added },
          },
          tx,
        );
        return tx.product.findUniqueOrThrow({ where: { id }, select: PRODUCT_SELECT });
      }),
    );
    return presentProduct(row);
  }

  /**
   * Sets which pictures and videos a product shows, and in what order. The
   * list replaces the old one; the first file is the cover.
   */
  async setMedia(actor: AuthUser, id: string, input: SetProductMediaInput): Promise<Product> {
    await this.assertMediaExist(input.mediaIds);

    const row = await this.prisma.$transaction(async (tx) => {
      // Locked, so two people arranging the same product do not interleave.
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM products WHERE id = ${id}::uuid FOR UPDATE`;
      if (locked.length === 0) {
        throw productNotFound();
      }
      const before = await tx.productMedia.findMany({
        where: { productId: id },
        select: { mediaId: true },
        orderBy: { position: 'asc' },
      });
      await tx.productMedia.deleteMany({ where: { productId: id } });
      await tx.productMedia.createMany({ data: inOrder(id, input.mediaIds) });
      await this.audit.record(
        {
          action: 'product.media',
          actorUserId: actor.id,
          entityType: 'product',
          entityId: id,
          before: { mediaIds: before.map((item) => item.mediaId) },
          after: { mediaIds: input.mediaIds },
        },
        tx,
      );
      return tx.product.findUniqueOrThrow({ where: { id }, select: PRODUCT_SELECT });
    });
    return presentProduct(row);
  }

  async addVariant(actor: AuthUser, productId: string, input: NewVariantInput): Promise<Product> {
    await this.assertDescribable(null, [input]);
    await this.assertBarcodesFree(input.barcode ? [input.barcode] : []);

    const row = await this.writing(() =>
      this.prisma.$transaction(async (tx) => {
        // Locks the product, so two variants added at once get different numbers.
        const locked = await tx.$queryRaw<Array<{ code: string }>>`
          SELECT code FROM products WHERE id = ${productId}::uuid FOR UPDATE`;
        const code = locked[0]?.code;
        if (!code) {
          throw productNotFound();
        }

        const existing = await tx.productVariant.findMany({
          where: { productId },
          select: { position: true, colorId: true, sizeId: true, materialId: true },
        });
        if (existing.some((variant) => combinationOf(variant) === combinationOf(input))) {
          throw variantExists();
        }
        const position = Math.max(0, ...existing.map((variant) => variant.position)) + 1;
        const created = await this.insertVariant(tx, actor, productId, code, position, input);

        await this.audit.record(
          {
            action: 'variant.create',
            actorUserId: actor.id,
            entityType: 'variant',
            entityId: created.id,
            after: { sku: created.sku },
          },
          tx,
        );
        return tx.product.findUniqueOrThrow({ where: { id: productId }, select: PRODUCT_SELECT });
      }),
    );
    return presentProduct(row);
  }

  /** Changes what a variant is, not what it costs: see `changePrices()`. */
  async updateVariant(actor: AuthUser, id: string, input: UpdateVariantInput): Promise<Variant> {
    const before = await this.prisma.productVariant.findUnique({
      where: { id },
      select: {
        productId: true,
        colorId: true,
        sizeId: true,
        materialId: true,
        barcode: true,
        isActive: true,
      },
    });
    if (!before) {
      throw variantNotFound();
    }
    await this.assertDescribable(null, [input]);
    if (input.barcode && input.barcode !== before.barcode) {
      await this.assertBarcodesFree([input.barcode]);
    }
    const twin = await this.prisma.productVariant.findFirst({
      where: {
        productId: before.productId,
        id: { not: id },
        colorId: input.colorId,
        sizeId: input.sizeId,
        materialId: input.materialId,
      },
      select: { id: true },
    });
    if (twin) {
      throw variantExists();
    }

    const { productId: _, ...beforeFields } = before;
    const row = await this.writing(() =>
      this.prisma.$transaction(async (tx) => {
        const updated = await tx.productVariant.update({
          where: { id },
          data: input,
          select: VARIANT_SELECT,
        });
        await this.audit.record(
          {
            action: 'variant.update',
            actorUserId: actor.id,
            entityType: 'variant',
            entityId: id,
            before: beforeFields,
            after: input,
          },
          tx,
        );
        return updated;
      }),
    );
    return presentVariant(row);
  }

  /**
   * Sets the selling prices and records each one that actually changed in
   * the price history. Sending the current prices again changes nothing.
   */
  async changePrices(actor: AuthUser, id: string, input: ChangePricesInput): Promise<Variant> {
    const row = await this.prisma.$transaction((tx) => this.applyPrices(tx, actor, id, input));
    return presentVariant(row);
  }

  /** The same for several variants of one product: every price changes, or none does. */
  async changeProductPrices(
    actor: AuthUser,
    productId: string,
    input: ChangeProductPricesInput,
  ): Promise<Product> {
    const row = await this.prisma.$transaction(async (tx) => {
      const owned = await tx.productVariant.findMany({
        where: { productId, id: { in: input.prices.map((item) => item.variantId) } },
        select: { id: true },
      });
      if (owned.length !== input.prices.length) {
        const product = await tx.product.findUnique({
          where: { id: productId },
          select: { id: true },
        });
        throw product ? variantNotFound() : productNotFound();
      }
      // In a fixed order, so two saves of the same product cannot deadlock.
      const ordered = [...input.prices].sort((a, b) => a.variantId.localeCompare(b.variantId));
      for (const { variantId, ...prices } of ordered) {
        await this.applyPrices(tx, actor, variantId, { ...prices, reason: input.reason });
      }
      return tx.product.findUniqueOrThrow({ where: { id: productId }, select: PRODUCT_SELECT });
    });
    return presentProduct(row);
  }

  /**
   * The one place a selling price changes after a variant exists. Runs in
   * the caller's transaction; the bulk update from a sheet uses it too.
   */
  async applyPrices(
    tx: Prisma.TransactionClient,
    actor: AuthUser,
    id: string,
    input: ChangePricesInput,
  ): Promise<VariantRow> {
    const retailPrice = new Prisma.Decimal(input.retailPrice);
    const wholesalePrice = input.wholesalePrice ? new Prisma.Decimal(input.wholesalePrice) : null;

    // Locked, so two price changes at once are recorded one after the other.
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM product_variants WHERE id = ${id}::uuid FOR UPDATE`;
    if (locked.length === 0) {
      throw variantNotFound();
    }
    const before = await tx.productVariant.findUniqueOrThrow({
      where: { id },
      select: { retailPrice: true, wholesalePrice: true },
    });

    const changes = [
      { kind: 'RETAIL' as const, oldPrice: before.retailPrice, newPrice: retailPrice },
      { kind: 'WHOLESALE' as const, oldPrice: before.wholesalePrice, newPrice: wholesalePrice },
    ].filter(({ oldPrice, newPrice }) =>
      oldPrice === null || newPrice === null ? oldPrice !== newPrice : !oldPrice.equals(newPrice),
    );

    if (changes.length > 0) {
      await tx.priceHistory.createMany({
        data: changes.map((change) => ({
          ...change,
          variantId: id,
          reason: input.reason,
          changedById: actor.id,
        })),
      });
      await this.audit.record(
        {
          action: 'price.update',
          actorUserId: actor.id,
          entityType: 'variant',
          entityId: id,
          before: {
            retailPrice: money(before.retailPrice),
            wholesalePrice: before.wholesalePrice && money(before.wholesalePrice),
          },
          after: {
            retailPrice: money(retailPrice),
            wholesalePrice: wholesalePrice && money(wholesalePrice),
            reason: input.reason,
          },
        },
        tx,
      );
    }
    return tx.productVariant.update({
      where: { id },
      data: { retailPrice, wholesalePrice },
      select: VARIANT_SELECT,
    });
  }

  /** Sets or clears the lowest price a cashier may sell at without approval. */
  async setMinPrice(actor: AuthUser, id: string, input: SetMinPriceInput): Promise<Variant> {
    const minPrice =
      input.minPrice === null ? null : new Prisma.Decimal(normalizeMoney(input.minPrice));
    const row = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM product_variants WHERE id = ${id}::uuid FOR UPDATE`;
      if (locked.length === 0) {
        throw variantNotFound();
      }
      const before = await tx.productVariant.findUniqueOrThrow({
        where: { id },
        select: { minPrice: true, retailPrice: true },
      });
      if (minPrice && minPrice.greaterThan(before.retailPrice)) {
        throw rejection(
          HttpStatus.BAD_REQUEST,
          'MIN_PRICE_ABOVE_RETAIL',
          'The lowest price cannot be above the retail price',
        );
      }
      const same =
        before.minPrice === null || minPrice === null
          ? before.minPrice === minPrice
          : before.minPrice.equals(minPrice);
      if (!same) {
        await tx.priceHistory.create({
          data: {
            kind: 'MINIMUM',
            variantId: id,
            oldPrice: before.minPrice,
            newPrice: minPrice,
            reason: input.reason,
            changedById: actor.id,
          },
        });
        await this.audit.record(
          {
            action: 'price.minimum',
            actorUserId: actor.id,
            entityType: 'variant',
            entityId: id,
            before: { minPrice: before.minPrice && money(before.minPrice) },
            after: { minPrice: minPrice && money(minPrice), reason: input.reason },
          },
          tx,
        );
      }
      return tx.productVariant.update({
        where: { id },
        data: { minPrice },
        select: VARIANT_SELECT,
      });
    });
    return presentVariant(row);
  }

  /**
   * Replaces the wholesale quantity steps of some of a product's variants,
   * together or not at all. Each step must be below the price it improves
   * on and more pieces never cost more (`tierProblem`). Recorded in the audit
   * log; the steps are rules for pricing, not prices a sale was made at.
   */
  async setTiers(actor: AuthUser, productId: string, input: SetPriceTiersInput): Promise<Product> {
    const ids = input.variants.map((item) => item.variantId).sort();
    await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id::text FROM product_variants
        WHERE id = ANY(${ids}::uuid[]) AND product_id = ${productId}::uuid
        ORDER BY id FOR UPDATE`;
      if (locked.length !== ids.length) {
        throw variantNotFound();
      }
      const variants = await tx.productVariant.findMany({
        where: { id: { in: ids } },
        select: {
          id: true,
          sku: true,
          retailPrice: true,
          wholesalePrice: true,
          priceTiers: {
            select: { minQuantity: true, price: true },
            orderBy: { minQuantity: 'asc' },
          },
        },
      });
      const byId = new Map(variants.map((variant) => [variant.id, variant]));
      for (const item of input.variants) {
        const variant = byId.get(item.variantId);
        if (!variant) {
          throw variantNotFound();
        }
        const tiers = item.tiers.map((tier) => ({
          minQuantity: tier.minQuantity,
          price: normalizeMoney(tier.price),
        }));
        const problem = tierProblem(
          {
            retailPrice: money(variant.retailPrice),
            wholesalePrice: variant.wholesalePrice && money(variant.wholesalePrice),
          },
          tiers,
        );
        if (problem) {
          throw rejection(
            HttpStatus.BAD_REQUEST,
            problem,
            problem === 'TIER_NOT_BELOW'
              ? 'A quantity price must be below the wholesale price'
              : 'More pieces cannot cost more each',
            [variant.sku],
          );
        }
        const before = variant.priceTiers.map((tier) => ({
          minQuantity: tier.minQuantity,
          price: money(tier.price),
        }));
        const after = [...tiers].sort((a, b) => a.minQuantity - b.minQuantity);
        if (JSON.stringify(before) === JSON.stringify(after)) {
          continue;
        }
        await tx.priceTier.deleteMany({ where: { variantId: variant.id } });
        if (after.length > 0) {
          await tx.priceTier.createMany({
            data: after.map((tier) => ({
              variantId: variant.id,
              minQuantity: tier.minQuantity,
              price: new Prisma.Decimal(tier.price),
              createdById: actor.id,
            })),
          });
        }
        await this.audit.record(
          {
            action: 'price.tiers',
            actorUserId: actor.id,
            entityType: 'variant',
            entityId: variant.id,
            before: { tiers: before },
            after: { tiers: after },
          },
          tx,
        );
      }
    });
    return this.get(productId);
  }

  async priceHistory(variantId: string): Promise<PriceChange[]> {
    const variant = await this.prisma.productVariant.findUnique({
      where: { id: variantId },
      select: { id: true },
    });
    if (!variant) {
      throw variantNotFound();
    }
    const rows = await this.prisma.priceHistory.findMany({
      where: { variantId },
      orderBy: [{ changedAt: 'desc' }, { id: 'desc' }],
      take: 200,
    });
    const people = new Map(
      (
        await this.prisma.user.findMany({
          where: { id: { in: rows.flatMap((row) => row.changedById ?? []) } },
          select: { id: true, fullName: true },
        })
      ).map((user) => [user.id, user]),
    );
    return rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      oldPrice: row.oldPrice && money(row.oldPrice),
      newPrice: row.newPrice && money(row.newPrice),
      reason: row.reason,
      changedBy: (row.changedById && people.get(row.changedById)) || null,
      changedAt: row.changedAt.toISOString(),
    }));
  }

  /**
   * What a scan or a few typed letters find. A barcode or a whole SKU is an
   * exact answer and comes back alone; anything else matches part of a
   * product name, product code or SKU. Only items that can be sold.
   */
  async searchVariants(query: VariantSearchQuery): Promise<VariantSearchHit[]> {
    const sellable = { isActive: true, product: { isActive: true } } as const;
    const select = {
      ...VARIANT_SELECT,
      product: {
        select: {
          id: true,
          code: true,
          name: true,
          categoryId: true,
          category: { select: { parentId: true } },
        },
      },
    };
    type Hit = VariantRow & {
      product: {
        id: string;
        code: string;
        name: string;
        categoryId: string;
        category: { parentId: string | null };
      };
    };
    const present = (rows: Hit[]): VariantSearchHit[] =>
      rows.map(({ product, ...variant }) => ({
        ...presentVariant(variant),
        product: {
          id: product.id,
          code: product.code,
          name: product.name,
          categoryIds: [
            product.categoryId,
            ...(product.category.parentId ? [product.category.parentId] : []),
          ],
        },
      }));

    const exact = await this.prisma.productVariant.findMany({
      where: {
        ...sellable,
        OR: [{ barcode: query.q }, { sku: { equals: query.q, mode: 'insensitive' } }],
      },
      select,
      take: query.limit,
    });
    if (exact.length > 0) {
      return present(exact);
    }

    const partial = await this.prisma.productVariant.findMany({
      where: {
        ...sellable,
        OR: [
          { sku: { contains: query.q, mode: 'insensitive' } },
          { product: { name: { contains: query.q, mode: 'insensitive' } } },
          { product: { code: { contains: query.q, mode: 'insensitive' } } },
        ],
      },
      select,
      orderBy: [{ product: { name: 'asc' } }, { position: 'asc' }],
      take: query.limit,
    });
    return present(partial);
  }

  // Helpers

  private async insertVariant(
    tx: Prisma.TransactionClient,
    actor: AuthUser,
    productId: string,
    code: string,
    position: number,
    input: NewVariantInput,
  ) {
    const retailPrice = new Prisma.Decimal(normalizeMoney(input.retailPrice));
    const wholesalePrice = input.wholesalePrice
      ? new Prisma.Decimal(normalizeMoney(input.wholesalePrice))
      : null;

    const variant = await tx.productVariant.create({
      data: {
        productId,
        position,
        sku: skuOf(code, position),
        barcode: input.barcode,
        colorId: input.colorId,
        sizeId: input.sizeId,
        materialId: input.materialId,
        retailPrice,
        wholesalePrice,
      },
      select: { id: true, sku: true },
    });
    // The first prices are history too: the list starts where the variant does.
    await tx.priceHistory.createMany({
      data: [
        { variantId: variant.id, kind: 'RETAIL', newPrice: retailPrice, changedById: actor.id },
        ...(wholesalePrice
          ? [
              {
                variantId: variant.id,
                kind: 'WHOLESALE' as const,
                newPrice: wholesalePrice,
                changedById: actor.id,
              },
            ]
          : []),
      ],
    });
    return variant;
  }

  /**
   * Checks that everything a product or variant points at exists, is in use,
   * and is of the right kind: a size offered as a colour is refused.
   */
  private async assertDescribable(
    product: { categoryId: string; brandId: string | null } | null,
    variants: Options[],
  ): Promise<void> {
    if (product) {
      const [category, brand] = await Promise.all([
        this.prisma.category.findFirst({
          where: { id: product.categoryId, isActive: true },
          select: { id: true },
        }),
        product.brandId
          ? this.prisma.brand.findFirst({
              where: { id: product.brandId, isActive: true },
              select: { id: true },
            })
          : null,
      ]);
      if (!category) {
        throw rejection(HttpStatus.BAD_REQUEST, 'CATEGORY_NOT_FOUND', 'No such category');
      }
      if (product.brandId && !brand) {
        throw rejection(HttpStatus.BAD_REQUEST, 'BRAND_NOT_FOUND', 'No such brand');
      }
    }

    const wanted: Array<[string, AttributeKind]> = variants.flatMap((variant) => [
      ...(variant.colorId ? [[variant.colorId, 'COLOR'] as [string, AttributeKind]] : []),
      ...(variant.sizeId ? [[variant.sizeId, 'SIZE'] as [string, AttributeKind]] : []),
      ...(variant.materialId ? [[variant.materialId, 'MATERIAL'] as [string, AttributeKind]] : []),
    ]);
    if (wanted.length === 0) {
      return;
    }
    const known = new Map(
      (
        await this.prisma.attributeValue.findMany({
          where: { id: { in: wanted.map(([id]) => id) }, isActive: true },
          select: { id: true, kind: true },
        })
      ).map((row) => [row.id, row.kind]),
    );
    if (wanted.some(([id, kind]) => known.get(id) !== kind)) {
      throw rejection(
        HttpStatus.BAD_REQUEST,
        'ATTRIBUTE_NOT_FOUND',
        'A colour, size or material does not exist or is of the wrong kind',
      );
    }
  }

  private async assertMediaExist(mediaIds: string[]): Promise<void> {
    if (mediaIds.length === 0) {
      return;
    }
    const found = await this.prisma.mediaFile.count({ where: { id: { in: mediaIds } } });
    if (found !== mediaIds.length) {
      throw rejection(HttpStatus.BAD_REQUEST, 'MEDIA_NOT_FOUND', 'A chosen file no longer exists');
    }
  }

  private async assertBarcodesFree(barcodes: string[]): Promise<void> {
    if (new Set(barcodes).size !== barcodes.length) {
      throw barcodeTaken();
    }
    if (barcodes.length === 0) {
      return;
    }
    const taken = await this.prisma.productVariant.findFirst({
      where: { barcode: { in: barcodes } },
      select: { id: true },
    });
    if (taken) {
      throw barcodeTaken();
    }
  }

  /**
   * The checks above run before the write, so two requests at once could
   * both pass them. The unique indexes are what finally decide; this turns
   * their refusal into the same answers.
   */
  private async writing<T>(write: () => Promise<T>): Promise<T> {
    try {
      return await write();
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw JSON.stringify(error.meta ?? {}).includes('barcode')
          ? barcodeTaken()
          : variantExists();
      }
      throw error;
    }
  }
}

const inOrder = (productId: string, mediaIds: string[]) =>
  mediaIds.map((mediaId, index) => ({ productId, mediaId, position: index + 1 }));

function assertDistinct(variants: Options[]): void {
  if (new Set(variants.map(combinationOf)).size !== variants.length) {
    throw variantExists();
  }
}

function presentVariant(row: VariantRow): Variant {
  return {
    id: row.id,
    sku: row.sku,
    barcode: row.barcode,
    color: row.color,
    size: row.size,
    material: row.material,
    retailPrice: money(row.retailPrice),
    wholesalePrice: row.wholesalePrice && money(row.wholesalePrice),
    minPrice: row.minPrice && money(row.minPrice),
    tiers: row.priceTiers.map((tier) => ({
      minQuantity: tier.minQuantity,
      price: money(tier.price),
    })),
    isActive: row.isActive,
  };
}

function presentSummary(row: SummaryRow) {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description,
    category: {
      id: row.category.id,
      name: row.category.name,
      parentName: row.category.parent?.name ?? null,
    },
    brand: row.brand,
    isActive: row.isActive,
  };
}

function presentProduct(row: ProductRow): Product {
  return {
    ...presentSummary(row),
    variants: row.variants.map(presentVariant),
    media: row.media.map((item) => presentMedia(item.media)),
  };
}
