import { HttpStatus, Injectable } from '@nestjs/common';
import {
  BARCODE_PATTERN,
  compareMoney,
  hasGlobalPermission,
  isZeroMoney,
  PERMISSIONS,
  SKU_PATTERN,
  variantLabel,
  type AuthUser,
  type ImportIssue,
  type ProductUpdateField,
  type ProductUpdatePreview,
  type ProductUpdateResult,
} from '@bag-erp/shared';
import { rejection } from '../../../common/errors/reject.js';
import { readSheetRows, type SheetCell } from '../../../common/spreadsheet/read-sheet.js';
import { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { AuditService } from '../../audit/audit.service.js';
import { TransfersService } from '../../transfers/transfers.service.js';
import { ProductsService } from '../products.service.js';
import { IMPORT_COLUMNS, normalizeTitle, PRODUCTS_SHEET } from './import-format.js';
import { moneyOf, textOf } from './import-parser.js';
import { SKU_COLUMN, STATUS_COLUMN } from './product-export.service.js';

const SHOWN = 200;
const TIMEOUT_MS = 120_000;
const OPTION = { select: { name: true } } as const;

/** Columns read; the others in a catalogue export are left as they are. */
const READ = {
  sku: SKU_COLUMN,
  retailPrice: IMPORT_COLUMNS.retailPrice,
  wholesalePrice: IMPORT_COLUMNS.wholesalePrice,
  barcode: IMPORT_COLUMNS.barcode,
} as const;
type ReadField = keyof typeof READ;

/** Columns of the catalogue export that are known but not read: not "ignored". */
const KNOWN_TITLES = new Set(
  [...Object.values(IMPORT_COLUMNS), SKU_COLUMN, STATUS_COLUMN].map(normalizeTitle),
);

interface Change {
  variantId: string;
  productId: string;
  sku: string;
  productName: string;
  variantLabel: string;
  retailPrice: { from: string; to: string } | null;
  wholesalePrice: { from: string | null; to: string } | null;
  barcode: { from: string | null; to: string } | null;
}

interface Checked {
  rows: number;
  changes: Change[];
  issues: ImportIssue[];
  ignoredColumns: string[];
}

/**
 * Changes prices and barcodes of existing variants from a sheet, matched by
 * SKU: typically the catalogue export, edited. An empty cell leaves that
 * value as it is. As with every import, one problem stops all of it.
 */
@Injectable()
export class ProductUpdateService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly products: ProductsService,
    private readonly transfers: TransfersService,
  ) {}

  async preview(file: Buffer | undefined): Promise<ProductUpdatePreview> {
    const checked = await this.check(file);
    const changes = checked.changes.flatMap((change) =>
      (['retailPrice', 'wholesalePrice', 'barcode'] as const).flatMap(
        (field: ProductUpdateField) => {
          const value = change[field];
          return value
            ? [
                {
                  sku: change.sku,
                  productName: change.productName,
                  variantLabel: change.variantLabel,
                  field,
                  from: value.from,
                  to: value.to,
                },
              ]
            : [];
        },
      ),
    );
    return {
      rows: checked.rows,
      variants: checked.changes.length,
      changes: changes.slice(0, SHOWN),
      changeCount: changes.length,
      issues: checked.issues.slice(0, SHOWN),
      issueCount: checked.issues.length,
      ignoredColumns: checked.ignoredColumns,
      changesPrices: checked.changes.some((change) => change.retailPrice || change.wholesalePrice),
    };
  }

  async apply(
    actor: AuthUser,
    file: Buffer | undefined,
    fileName: string,
  ): Promise<ProductUpdateResult> {
    const checked = await this.check(file);
    if (checked.issues.length > 0) {
      throw rejection(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'IMPORT_HAS_ISSUES',
        `The file has ${checked.issues.length} problems; nothing was changed`,
      );
    }
    const pricing = checked.changes.filter((change) => change.retailPrice || change.wholesalePrice);
    if (pricing.length > 0 && !hasGlobalPermission(actor, PERMISSIONS.PRICE_UPDATE)) {
      throw rejection(HttpStatus.FORBIDDEN, 'PERMISSION_DENIED', 'Changing prices is not allowed');
    }
    const barcodes = checked.changes.filter((change) => change.barcode);

    try {
      await this.prisma.$transaction(
        async (tx) => {
          // A fixed order, so two updates at once cannot deadlock.
          for (const change of [...pricing].sort((a, b) =>
            a.variantId.localeCompare(b.variantId),
          )) {
            const current = await tx.productVariant.findUniqueOrThrow({
              where: { id: change.variantId },
              select: { retailPrice: true, wholesalePrice: true },
            });
            await this.products.applyPrices(tx, actor, change.variantId, {
              retailPrice: change.retailPrice?.to ?? current.retailPrice.toFixed(2),
              wholesalePrice: change.wholesalePrice
                ? change.wholesalePrice.to
                : (current.wholesalePrice?.toFixed(2) ?? null),
              reason: `Excel update: ${fileName}`.slice(0, 200),
            });
          }
          for (const change of barcodes) {
            await tx.productVariant.update({
              where: { id: change.variantId },
              data: { barcode: change.barcode?.to },
            });
          }
          await this.audit.record(
            {
              action: 'product.import_update',
              actorUserId: actor.id,
              entityType: 'product',
              after: {
                fileName,
                variants: checked.changes.length,
                prices: pricing.length,
                barcodes: barcodes.length,
              },
            },
            tx,
          );
          await this.transfers.record(
            { kind: 'PRODUCTS_UPDATE', fileName, rows: checked.rows, userId: actor.id },
            tx,
          );
        },
        { timeout: TIMEOUT_MS },
      );
    } catch (error) {
      // Another save took the barcode after the check.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw rejection(HttpStatus.CONFLICT, 'BARCODE_TAKEN', 'A barcode is already in use');
      }
      throw error;
    }

    return { variants: checked.changes.length, prices: pricing.length, barcodes: barcodes.length };
  }

  private async check(file: Buffer | undefined): Promise<Checked> {
    const [titles = [], ...body] = await readSheetRows(file, PRODUCTS_SHEET);
    const at = new Map<ReadField, number>();
    const ignoredColumns: string[] = [];
    titles.forEach((cell, index) => {
      const title = textOf(cell);
      const field = (Object.keys(READ) as ReadField[]).find(
        (key) => normalizeTitle(READ[key]) === normalizeTitle(title),
      );
      if (field && !at.has(field)) {
        at.set(field, index);
      } else if (title && !KNOWN_TITLES.has(normalizeTitle(title))) {
        ignoredColumns.push(title);
      }
    });
    if (!at.has('sku')) {
      throw rejection(
        HttpStatus.BAD_REQUEST,
        'IMPORT_MISSING_COLUMNS',
        'Row 1 needs the column: SKU',
      );
    }

    const issues: ImportIssue[] = [];
    const flag = (row: number, field: ReadField | null, issue: ImportIssue['issue'], value = '') =>
      issues.push({
        row,
        column: field ? READ[field] : null,
        issue,
        value: value ? value.slice(0, 60) : null,
      });
    const cell = (row: SheetCell[], field: ReadField) => {
      const index = at.get(field);
      return index === undefined ? '' : textOf(row[index]);
    };

    interface Wanted {
      row: number;
      sku: string;
      retailPrice: string | null;
      wholesalePrice: string | null;
      barcode: string | null;
    }
    const wanted: Wanted[] = [];
    const seenSkus = new Map<string, number>();
    const seenBarcodes = new Map<string, number>();
    let rows = 0;

    body.forEach((cells, index) => {
      const row = index + 2;
      if (cells.every((value) => textOf(value) === '')) {
        return;
      }
      rows += 1;
      const sku = cell(cells, 'sku').toUpperCase();
      if (!sku) {
        flag(row, 'sku', 'REQUIRED');
        return;
      }
      if (seenSkus.has(sku)) {
        flag(row, 'sku', 'DUPLICATE_ITEM', sku);
        return;
      }
      seenSkus.set(sku, row);

      const price = (field: 'retailPrice' | 'wholesalePrice') => {
        const text = cell(cells, field);
        if (!text) {
          return null;
        }
        const amount = moneyOf(text);
        if (amount === null) {
          flag(row, field, 'INVALID_PRICE', text);
          return null;
        }
        if (field === 'retailPrice' && isZeroMoney(amount)) {
          flag(row, field, 'ZERO_PRICE', text);
          return null;
        }
        return amount;
      };
      const retailPrice = price('retailPrice');
      const wholesalePrice = price('wholesalePrice');

      let barcode: string | null = cell(cells, 'barcode') || null;
      if (barcode) {
        if (!BARCODE_PATTERN.test(barcode)) {
          flag(row, 'barcode', 'INVALID_BARCODE', barcode);
          barcode = null;
        } else if (SKU_PATTERN.test(barcode)) {
          flag(row, 'barcode', 'BARCODE_LIKE_SKU', barcode);
          barcode = null;
        } else if (seenBarcodes.has(barcode)) {
          flag(row, 'barcode', 'DUPLICATE_BARCODE', barcode);
          barcode = null;
        } else {
          seenBarcodes.set(barcode, row);
        }
      }
      wanted.push({ row, sku, retailPrice, wholesalePrice, barcode });
    });

    const variants = await this.prisma.productVariant.findMany({
      where: { sku: { in: wanted.map((item) => item.sku) } },
      select: {
        id: true,
        sku: true,
        barcode: true,
        retailPrice: true,
        wholesalePrice: true,
        productId: true,
        color: OPTION,
        size: OPTION,
        material: OPTION,
        product: { select: { name: true } },
      },
    });
    const bySku = new Map(variants.map((variant) => [variant.sku.toUpperCase(), variant]));
    const newBarcodes = wanted.flatMap((item) => (item.barcode ? [item.barcode] : []));
    const holders = new Map(
      (newBarcodes.length === 0
        ? []
        : await this.prisma.productVariant.findMany({
            where: { barcode: { in: newBarcodes } },
            select: { id: true, barcode: true },
          })
      ).map((holder) => [holder.barcode ?? '', holder.id]),
    );

    const changes: Change[] = [];
    for (const item of wanted) {
      const variant = bySku.get(item.sku);
      if (!variant) {
        flag(item.row, 'sku', 'UNKNOWN_ITEM', item.sku);
        continue;
      }
      const retailFrom = variant.retailPrice.toFixed(2);
      const wholesaleFrom = variant.wholesalePrice?.toFixed(2) ?? null;
      const retailTo = item.retailPrice ?? retailFrom;
      const wholesaleTo = item.wholesalePrice ?? wholesaleFrom;
      if (wholesaleTo !== null && compareMoney(wholesaleTo, retailTo) > 0) {
        flag(item.row, 'wholesalePrice', 'WHOLESALE_ABOVE_RETAIL', wholesaleTo);
        continue;
      }
      if (item.barcode) {
        const holder = holders.get(item.barcode);
        if (holder && holder !== variant.id) {
          flag(item.row, 'barcode', 'BARCODE_TAKEN', item.barcode);
          continue;
        }
      }
      const change: Change = {
        variantId: variant.id,
        productId: variant.productId,
        sku: variant.sku,
        productName: variant.product.name,
        variantLabel: variantLabel(variant),
        retailPrice:
          item.retailPrice && compareMoney(item.retailPrice, retailFrom) !== 0
            ? { from: retailFrom, to: item.retailPrice }
            : null,
        wholesalePrice:
          item.wholesalePrice &&
          (wholesaleFrom === null || compareMoney(item.wholesalePrice, wholesaleFrom) !== 0)
            ? { from: wholesaleFrom, to: item.wholesalePrice }
            : null,
        barcode:
          item.barcode && item.barcode !== variant.barcode
            ? { from: variant.barcode, to: item.barcode }
            : null,
      };
      if (change.retailPrice || change.wholesalePrice || change.barcode) {
        changes.push(change);
      }
    }

    issues.sort((a, b) => a.row - b.row);
    return { rows, changes, issues, ignoredColumns };
  }
}
