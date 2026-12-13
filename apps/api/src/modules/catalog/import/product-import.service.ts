import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type AttributeKind,
  type AuthUser,
  type ImportIssue,
  type ImportPreview,
  type ImportResult,
} from '@bag-erp/shared';
import { rejection } from '../../../common/errors/reject.js';
import { readSheetRows } from '../../../common/spreadsheet/read-sheet.js';
import { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { AuditService } from '../../audit/audit.service.js';
import { TransfersService } from '../../transfers/transfers.service.js';
import { CountersService } from '../counters.service.js';
import { IMPORT_COLUMNS, PRODUCTS_SHEET } from './import-format.js';
import { parseImport, type ParsedProduct } from './import-parser.js';

const SHOWN_ISSUES = 200;
const IMPORT_TIMEOUT_MS = 120_000;

const KINDS: Array<{ kind: AttributeKind; field: 'color' | 'size' | 'material' }> = [
  { kind: 'COLOR', field: 'color' },
  { kind: 'SIZE', field: 'size' },
  { kind: 'MATERIAL', field: 'material' },
];

const keyOf = (text: string) => text.toLowerCase();
const unique = (names: string[]) => {
  const seen = new Map<string, string>();
  for (const name of names) {
    if (!seen.has(keyOf(name))) {
      seen.set(keyOf(name), name);
    }
  }
  return [...seen.values()];
};
const subKey = (category: string, sub: string) => `${keyOf(category)}\u0000${keyOf(sub)}`;

interface Known {
  categories: Map<string, { id: string; isActive: boolean }>;
  subCategories: Map<string, { id: string; isActive: boolean }>;
  brands: Map<string, { id: string; isActive: boolean }>;
  attributes: Record<AttributeKind, Map<string, { id: string; isActive: boolean }>>;
}

interface Checked {
  products: ParsedProduct[];
  issues: ImportIssue[];
  ignoredColumns: string[];
  known: Known;
}

/**
 * Creates products in bulk from a spreadsheet. A file is checked as a whole
 * first, against itself and the database; it is imported only when nothing
 * is wrong with it, and then all of it is saved, or none of it.
 */
@Injectable()
export class ProductImportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly counters: CountersService,
    private readonly transfers: TransfersService,
  ) {}

  async preview(file: Buffer | undefined): Promise<ImportPreview> {
    const checked = await this.check(file);
    const toCreate = this.toCreate(checked);
    return {
      products: checked.products.length,
      variants: checked.products.reduce((sum, product) => sum + product.variants.length, 0),
      toCreate: {
        categories: toCreate.categories,
        subCategories: toCreate.subCategories.map(([parent, name]) => `${parent} › ${name}`),
        brands: toCreate.brands,
        colors: toCreate.attributes.COLOR,
        sizes: toCreate.attributes.SIZE,
        materials: toCreate.attributes.MATERIAL,
      },
      issues: checked.issues.slice(0, SHOWN_ISSUES),
      issueCount: checked.issues.length,
      ignoredColumns: checked.ignoredColumns,
      examples: checked.products.slice(0, 5).map((product) => {
        const prices = product.variants.map((variant) => Number(variant.retailPrice));
        const at = (value: number) =>
          product.variants.find((variant) => Number(variant.retailPrice) === value)?.retailPrice ??
          '0.00';
        return {
          name: product.name,
          category: product.subCategory
            ? `${product.category} › ${product.subCategory}`
            : product.category,
          variants: product.variants.length,
          minPrice: at(Math.min(...prices)),
          maxPrice: at(Math.max(...prices)),
        };
      }),
    };
  }

  async import(actor: AuthUser, file: Buffer | undefined, fileName: string): Promise<ImportResult> {
    const checked = await this.check(file);
    if (checked.issues.length > 0) {
      throw rejection(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'IMPORT_HAS_ISSUES',
        'The file has problems; preview it to see them',
      );
    }
    if (checked.products.length === 0) {
      throw rejection(HttpStatus.BAD_REQUEST, 'IMPORT_EMPTY', 'The file has no products');
    }
    const toCreate = this.toCreate(checked);
    const variantCount = checked.products.reduce(
      (sum, product) => sum + product.variants.length,
      0,
    );

    await this.prisma.$transaction(
      async (tx) => {
        const { known } = checked;
        const remember = (
          map: Map<string, { id: string; isActive: boolean }>,
          rows: Array<{ id: string; name: string }>,
          keyFor: (row: { id: string; name: string }) => string = (row) => keyOf(row.name),
        ) => {
          for (const row of rows) {
            map.set(keyFor(row), { id: row.id, isActive: true });
          }
        };

        remember(
          known.categories,
          await tx.category.createManyAndReturn({
            data: toCreate.categories.map((name) => ({ name })),
            select: { id: true, name: true },
          }),
        );
        const subs = toCreate.subCategories.map(([parent, name]) => ({
          name,
          parentId: known.categories.get(keyOf(parent))?.id as string,
          parent,
        }));
        const createdSubs = await tx.category.createManyAndReturn({
          data: subs.map(({ name, parentId }) => ({ name, parentId })),
          select: { id: true, name: true, parentId: true },
        });
        for (const row of createdSubs) {
          const parent = subs.find(
            (sub) => sub.parentId === row.parentId && sub.name === row.name,
          )?.parent;
          if (parent) {
            known.subCategories.set(subKey(parent, row.name), { id: row.id, isActive: true });
          }
        }
        remember(
          known.brands,
          await tx.brand.createManyAndReturn({
            data: toCreate.brands.map((name) => ({ name })),
            select: { id: true, name: true },
          }),
        );
        for (const { kind } of KINDS) {
          remember(
            known.attributes[kind],
            await tx.attributeValue.createManyAndReturn({
              data: toCreate.attributes[kind].map((name) => ({ kind, name })),
              select: { id: true, name: true },
            }),
          );
        }

        const first = await this.counters.take('product', checked.products.length, tx);
        const codes = checked.products.map(
          (_, index) => `P${String(first + index).padStart(5, '0')}`,
        );
        const created = await tx.product.createManyAndReturn({
          data: checked.products.map((product, index) => ({
            code: codes[index] as string,
            name: product.name,
            description: product.description,
            categoryId: (product.subCategory
              ? known.subCategories.get(subKey(product.category, product.subCategory))?.id
              : known.categories.get(keyOf(product.category))?.id) as string,
            brandId: product.brand ? (known.brands.get(keyOf(product.brand))?.id ?? null) : null,
            createdById: actor.id,
          })),
          select: { id: true, code: true },
        });
        const idByCode = new Map(created.map((row) => [row.code, row.id]));

        const variants = checked.products.flatMap((product, index) => {
          const code = codes[index] as string;
          return product.variants.map((variant, position) => ({
            productId: idByCode.get(code) as string,
            position: position + 1,
            sku: `${code}-${String(position + 1).padStart(2, '0')}`,
            barcode: variant.barcode,
            colorId: variant.color
              ? (known.attributes.COLOR.get(keyOf(variant.color))?.id ?? null)
              : null,
            sizeId: variant.size
              ? (known.attributes.SIZE.get(keyOf(variant.size))?.id ?? null)
              : null,
            materialId: variant.material
              ? (known.attributes.MATERIAL.get(keyOf(variant.material))?.id ?? null)
              : null,
            retailPrice: new Prisma.Decimal(variant.retailPrice),
            wholesalePrice: variant.wholesalePrice
              ? new Prisma.Decimal(variant.wholesalePrice)
              : null,
          }));
        });
        const madeVariants = await tx.productVariant.createManyAndReturn({
          data: variants,
          select: { id: true, retailPrice: true, wholesalePrice: true },
        });
        // The first prices start each variant's price history, as for one made by hand.
        await tx.priceHistory.createMany({
          data: madeVariants.flatMap((variant) => [
            {
              variantId: variant.id,
              kind: 'RETAIL' as const,
              newPrice: variant.retailPrice,
              changedById: actor.id,
            },
            ...(variant.wholesalePrice
              ? [
                  {
                    variantId: variant.id,
                    kind: 'WHOLESALE' as const,
                    newPrice: variant.wholesalePrice,
                    changedById: actor.id,
                  },
                ]
              : []),
          ]),
        });

        await this.audit.record(
          {
            action: 'product.import',
            actorUserId: actor.id,
            entityType: 'product',
            after: {
              file: fileName.slice(0, 200),
              products: created.length,
              variants: madeVariants.length,
              codes: `${codes[0]} – ${codes.at(-1)}`,
              created: {
                categories: toCreate.categories.length + toCreate.subCategories.length,
                brands: toCreate.brands.length,
                options: KINDS.reduce((sum, { kind }) => sum + toCreate.attributes[kind].length, 0),
              },
            },
          },
          tx,
        );
        await this.transfers.record(
          {
            kind: 'PRODUCTS_NEW',
            fileName,
            rows: checked.products.reduce((sum, product) => sum + product.variants.length, 0),
            userId: actor.id,
          },
          tx,
        );
      },
      { timeout: IMPORT_TIMEOUT_MS, maxWait: 10_000 },
    );

    return { products: checked.products.length, variants: variantCount };
  }

  /** Reads the file and finds everything wrong with it. */
  private async check(file: Buffer | undefined): Promise<Checked> {
    const rows = await readSheetRows(file, PRODUCTS_SHEET);
    const parsed = parseImport(rows);
    if (parsed.missingColumns.length > 0) {
      throw rejection(
        HttpStatus.BAD_REQUEST,
        'IMPORT_MISSING_COLUMNS',
        `Row 1 needs the columns: ${parsed.missingColumns.join(', ')}`,
      );
    }
    const issues = [...parsed.issues];
    const known = await this.loadKnown();
    const products = parsed.products;

    const existing = await this.prisma.product.findMany({
      where: { name: { in: products.map((product) => product.name), mode: 'insensitive' } },
      select: { name: true },
    });
    const taken = new Set(existing.map((product) => keyOf(product.name)));

    const barcodes = products.flatMap((product) =>
      product.variants.flatMap((variant) => variant.barcode ?? []),
    );
    const usedBarcodes = new Set(
      barcodes.length === 0
        ? []
        : (
            await this.prisma.productVariant.findMany({
              where: { barcode: { in: barcodes } },
              select: { barcode: true },
            })
          ).map((variant) => variant.barcode),
    );

    const off = (row: number, column: string, value: string) =>
      issues.push({ row, column, issue: 'SWITCHED_OFF', value });

    for (const product of products) {
      if (taken.has(keyOf(product.name))) {
        issues.push({
          row: product.row,
          column: IMPORT_COLUMNS.name,
          issue: 'PRODUCT_EXISTS',
          value: product.name,
        });
      }
      if (product.category && known.categories.get(keyOf(product.category))?.isActive === false) {
        off(product.row, IMPORT_COLUMNS.category, product.category);
      }
      if (
        product.subCategory &&
        known.subCategories.get(subKey(product.category, product.subCategory))?.isActive === false
      ) {
        off(product.row, IMPORT_COLUMNS.subCategory, product.subCategory);
      }
      if (product.brand && known.brands.get(keyOf(product.brand))?.isActive === false) {
        off(product.row, IMPORT_COLUMNS.brand, product.brand);
      }
      for (const variant of product.variants) {
        for (const { kind, field } of KINDS) {
          const name = variant[field];
          if (name && known.attributes[kind].get(keyOf(name))?.isActive === false) {
            off(variant.row, IMPORT_COLUMNS[field], name);
          }
        }
        if (variant.barcode && usedBarcodes.has(variant.barcode)) {
          issues.push({
            row: variant.row,
            column: IMPORT_COLUMNS.barcode,
            issue: 'BARCODE_TAKEN',
            value: variant.barcode,
          });
        }
      }
    }

    issues.sort((a, b) => a.row - b.row);
    return { products, issues, ignoredColumns: parsed.ignoredColumns, known };
  }

  /** The names an import would add to the lists. */
  private toCreate({ products, known }: Checked) {
    const categories = unique(
      products
        .map((product) => product.category)
        .filter((name) => name && !known.categories.has(keyOf(name))),
    );
    const subCategories = new Map<string, [string, string]>();
    for (const product of products) {
      if (product.subCategory) {
        const key = subKey(product.category, product.subCategory);
        if (!known.subCategories.has(key) && !subCategories.has(key)) {
          subCategories.set(key, [
            categories.find((name) => keyOf(name) === keyOf(product.category)) ?? product.category,
            product.subCategory,
          ]);
        }
      }
    }
    const brands = unique(
      products
        .flatMap((product) => product.brand ?? [])
        .filter((name) => !known.brands.has(keyOf(name))),
    );
    const attributes = Object.fromEntries(
      KINDS.map(({ kind, field }) => [
        kind,
        unique(
          products
            .flatMap((product) => product.variants.flatMap((variant) => variant[field] ?? []))
            .filter((name) => !known.attributes[kind].has(keyOf(name))),
        ),
      ]),
    ) as Record<AttributeKind, string[]>;
    return { categories, subCategories: [...subCategories.values()], brands, attributes };
  }

  private async loadKnown(): Promise<Known> {
    const [categories, brands, attributes] = await Promise.all([
      this.prisma.category.findMany({
        select: { id: true, name: true, parentId: true, isActive: true },
      }),
      this.prisma.brand.findMany({ select: { id: true, name: true, isActive: true } }),
      this.prisma.attributeValue.findMany({
        select: { id: true, name: true, kind: true, isActive: true },
      }),
    ]);
    const topLevel = categories.filter((category) => !category.parentId);
    const parentName = new Map(topLevel.map((category) => [category.id, category.name]));
    const entry = (row: { id: string; isActive: boolean }) => ({
      id: row.id,
      isActive: row.isActive,
    });
    return {
      categories: new Map(topLevel.map((category) => [keyOf(category.name), entry(category)])),
      subCategories: new Map(
        categories
          .filter((category) => category.parentId && parentName.has(category.parentId))
          .map((category) => [
            subKey(parentName.get(category.parentId as string) as string, category.name),
            entry(category),
          ]),
      ),
      brands: new Map(brands.map((brand) => [keyOf(brand.name), entry(brand)])),
      attributes: Object.fromEntries(
        KINDS.map(({ kind }) => [
          kind,
          new Map(
            attributes
              .filter((row) => row.kind === kind)
              .map((row) => [keyOf(row.name), entry(row)]),
          ),
        ]),
      ) as Known['attributes'],
    };
  }
}
