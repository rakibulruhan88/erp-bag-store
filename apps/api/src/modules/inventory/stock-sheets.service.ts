import { HttpStatus, Injectable } from '@nestjs/common';
import {
  MAX_COUNT_LINES,
  PERMISSIONS,
  unitCostSchema,
  variantLabel,
  type Adjustment,
  type AuthUser,
  type CountSheetResult,
  type ImportIssue,
  type OpeningSheetPreview,
} from '@bag-erp/shared';
import { rejection } from '../../common/errors/reject.js';
import { readSheetRows, type SheetCell } from '../../common/spreadsheet/read-sheet.js';
import { sheetBuffer, type OutCell } from '../../common/spreadsheet/write-sheet.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { normalizeTitle } from '../catalog/import/import-format.js';
import { textOf } from '../catalog/import/import-parser.js';
import { datedFileName, TransfersService } from '../transfers/transfers.service.js';
import { AdjustmentsService } from './adjustments.service.js';
import { StockCountsService } from './stock-counts.service.js';
import { assertAt, assertStockLocation } from './stock-scope.js';

const SHOWN = 200;
const OPTION = { select: { name: true } } as const;

const COLUMNS = {
  sku: 'SKU',
  barcode: 'Barcode',
  product: 'Product',
  variant: 'Variant',
  inSystem: 'In system',
  counted: 'Counted',
  quantity: 'Quantity',
  unitCost: 'Unit cost',
} as const;
type Column = keyof typeof COLUMNS;

interface Item {
  id: string;
  sku: string;
  barcode: string | null;
  productName: string;
  variantLabel: string;
}

interface SheetLine {
  row: number;
  item: Item;
  quantity: number;
  unitCost: string | null;
}

/**
 * Stock as spreadsheets: a sheet of every item to fill in with opening
 * stock or with what was counted, and reading such a sheet back. Items are
 * found by SKU, else by barcode. A sheet with any problem changes nothing.
 */
@Injectable()
export class StockSheetsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly transfers: TransfersService,
    private readonly adjustments: AdjustmentsService,
    private readonly counts: StockCountsService,
  ) {}

  /** Every active item, with an empty Quantity and Unit cost to fill in. */
  async openingSheet(
    actor: AuthUser,
    locationId: string,
  ): Promise<{ file: Buffer; fileName: string }> {
    assertAt(actor, PERMISSIONS.STOCK_OPENING, locationId);
    const location = await this.location(locationId);
    const items = await this.items();
    const file = await sheetBuffer(
      'Opening stock',
      [
        { title: COLUMNS.sku, width: 13 },
        { title: COLUMNS.barcode, width: 18 },
        { title: COLUMNS.product, width: 30 },
        { title: COLUMNS.variant, width: 20 },
        { title: COLUMNS.quantity, width: 11, fillIn: true },
        { title: COLUMNS.unitCost, width: 11, fillIn: true },
      ],
      items.map((item): OutCell[] => [
        item.sku,
        item.barcode,
        item.productName,
        item.variantLabel || null,
        null,
        null,
      ]),
      [
        {
          sheet: 'How to fill',
          widths: [90],
          data: [
            [{ value: `Opening stock for ${location.name}`, fontWeight: 'bold', fontSize: 14 }],
            [],
            [
              'Write how many of each item this place holds in Quantity, and what one cost in Unit cost (leave it empty if not known).',
            ],
            [
              'Leave Quantity empty for items it does not hold; those rows are skipped. Do not change the SKU or Barcode.',
            ],
            [],
            [
              'প্রতিটা item এই জায়গায় কয়টা আছে, তা Quantity-তে লিখুন; এক পিসের কেনা দাম Unit cost-এ (জানা না থাকলে ফাঁকা রাখুন)।',
            ],
            [
              'যে item এখানে নেই, তার Quantity ফাঁকা রাখুন; সেই row বাদ যাবে। SKU বা Barcode বদলাবেন না।',
            ],
          ],
        },
      ],
    );
    const fileName = datedFileName(`opening-stock-${location.code.toLowerCase()}`);
    return { file, fileName };
  }

  /** Every active item with what the system holds here, and an empty Counted column. */
  async countSheet(
    actor: AuthUser,
    locationId: string,
  ): Promise<{ file: Buffer; fileName: string }> {
    assertAt(actor, PERMISSIONS.STOCK_ADJUST, locationId);
    const location = await this.location(locationId);
    const [items, levels] = await Promise.all([
      this.items(),
      this.prisma.stockLevel.findMany({
        where: { locationId },
        select: { variantId: true, qtyOnHand: true },
      }),
    ]);
    const held = new Map(levels.map((level) => [level.variantId, level.qtyOnHand]));
    const file = await sheetBuffer(
      'Count',
      [
        { title: COLUMNS.sku, width: 13 },
        { title: COLUMNS.barcode, width: 18 },
        { title: COLUMNS.product, width: 30 },
        { title: COLUMNS.variant, width: 20 },
        { title: COLUMNS.inSystem, width: 11 },
        { title: COLUMNS.counted, width: 11, fillIn: true },
      ],
      items.map((item): OutCell[] => [
        item.sku,
        item.barcode,
        item.productName,
        item.variantLabel || null,
        held.get(item.id) ?? 0,
        null,
      ]),
    );
    const fileName = datedFileName(`count-sheet-${location.code.toLowerCase()}`);
    await this.transfers.record({
      kind: 'COUNT_SHEET_OUT',
      fileName,
      rows: items.length,
      userId: actor.id,
      locationId,
    });
    return { file, fileName };
  }

  async previewOpening(
    actor: AuthUser,
    locationId: string,
    file: Buffer | undefined,
  ): Promise<OpeningSheetPreview> {
    assertAt(actor, PERMISSIONS.STOCK_OPENING, locationId);
    await assertStockLocation(this.prisma, locationId);
    const { lines, issues } = await this.read(file, 'quantity');
    return {
      lines: lines.length,
      units: lines.reduce((sum, line) => sum + line.quantity, 0),
      costedLines: lines.filter((line) => line.unitCost !== null).length,
      examples: lines.slice(0, 20).map((line) => ({
        sku: line.item.sku,
        productName: line.item.productName,
        variantLabel: line.item.variantLabel,
        quantity: line.quantity,
        unitCost: line.unitCost,
      })),
      issues: issues.slice(0, SHOWN),
      issueCount: issues.length,
    };
  }

  /** Enters the sheet as one opening stock document. */
  async enterOpening(
    actor: AuthUser,
    locationId: string,
    file: Buffer | undefined,
    fileName: string,
  ): Promise<Adjustment> {
    assertAt(actor, PERMISSIONS.STOCK_OPENING, locationId);
    const { lines, issues, rows } = await this.read(file, 'quantity');
    if (issues.length > 0) {
      throw rejection(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'IMPORT_HAS_ISSUES',
        `The sheet has ${issues.length} problems; nothing was entered`,
      );
    }
    if (lines.length === 0) {
      throw rejection(HttpStatus.BAD_REQUEST, 'IMPORT_EMPTY', 'No row has a quantity');
    }
    const adjustment = await this.adjustments.opening(actor, {
      locationId,
      note: `From sheet ${fileName}`.slice(0, 500),
      lines: lines.map((line) => ({
        variantId: line.item.id,
        quantity: line.quantity,
        unitCost: line.unitCost,
      })),
    });
    await this.transfers.record({
      kind: 'OPENING_STOCK',
      fileName,
      rows,
      userId: actor.id,
      locationId,
    });
    return adjustment;
  }

  /** Sets what was counted from a filled count sheet; rows left empty are skipped. */
  async importCount(
    actor: AuthUser,
    countId: string,
    file: Buffer | undefined,
    fileName: string,
  ): Promise<CountSheetResult> {
    const count = await this.counts.get(actor, countId);
    if (!count.canEdit) {
      throw rejection(HttpStatus.CONFLICT, 'COUNT_CLOSED', 'This count is no longer open');
    }
    const { lines, issues, rows } = await this.read(file, 'counted');
    if (count.items.length + lines.length > MAX_COUNT_LINES) {
      throw rejection(HttpStatus.BAD_REQUEST, 'COUNT_TOO_LARGE', 'This count has too many items');
    }
    if (issues.length > 0 || lines.length === 0) {
      return {
        applied: false,
        lines: lines.length,
        issues: issues.slice(0, SHOWN),
        issueCount: issues.length,
      };
    }
    await this.counts.setManyCounted(
      actor,
      countId,
      lines.map((line) => ({ variantId: line.item.id, countedQty: line.quantity })),
    );
    await this.transfers.record({
      kind: 'COUNT_SHEET_IN',
      fileName,
      rows,
      userId: actor.id,
      locationId: count.location.id,
    });
    return { applied: true, lines: lines.length, issues: [], issueCount: 0 };
  }

  /**
   * Reads item lines from a sheet: SKU or Barcode to find the item, and a
   * number column (`quantity` for opening stock, `counted` for a count). A
   * row whose number is empty is skipped.
   */
  private async read(
    file: Buffer | undefined,
    numberColumn: 'quantity' | 'counted',
  ): Promise<{ lines: SheetLine[]; issues: ImportIssue[]; rows: number }> {
    const [titles = [], ...body] = await readSheetRows(file);
    const at = new Map<Column, number>();
    titles.forEach((cell, index) => {
      const title = normalizeTitle(textOf(cell));
      const column = (Object.keys(COLUMNS) as Column[]).find(
        (key) => normalizeTitle(COLUMNS[key]) === title,
      );
      if (column && !at.has(column)) {
        at.set(column, index);
      }
    });
    if (!at.has(numberColumn) || (!at.has('sku') && !at.has('barcode'))) {
      throw rejection(
        HttpStatus.BAD_REQUEST,
        'IMPORT_MISSING_COLUMNS',
        `Row 1 needs SKU or Barcode, and ${COLUMNS[numberColumn]}`,
      );
    }
    const cell = (row: SheetCell[], column: Column) => {
      const index = at.get(column);
      return index === undefined ? '' : textOf(row[index]);
    };

    const issues: ImportIssue[] = [];
    const flag = (row: number, column: Column | null, issue: ImportIssue['issue'], value = '') =>
      issues.push({
        row,
        column: column ? COLUMNS[column] : null,
        issue,
        value: value ? value.slice(0, 60) : null,
      });

    const wanted: Array<{
      row: number;
      sku: string;
      barcode: string;
      quantity: number;
      unitCost: string | null;
    }> = [];
    let rows = 0;
    body.forEach((cells, index) => {
      const row = index + 2;
      const amount = cell(cells, numberColumn).replace(/,/g, '');
      if (!amount) {
        return;
      }
      rows += 1;
      const quantity = Number(amount);
      const lowest = numberColumn === 'quantity' ? 1 : 0;
      if (!/^\d+$/.test(amount) || quantity < lowest || quantity > 1_000_000) {
        flag(row, numberColumn, 'INVALID_QUANTITY', amount);
        return;
      }
      let unitCost: string | null = null;
      if (numberColumn === 'quantity') {
        const cost = cell(cells, 'unitCost').replace(/[,\s৳]/g, '');
        if (cost) {
          const parsed = unitCostSchema.safeParse(cost);
          if (!parsed.success) {
            flag(row, 'unitCost', 'INVALID_COST', cost);
            return;
          }
          unitCost = parsed.data;
        }
      }
      const sku = cell(cells, 'sku').toUpperCase();
      const barcode = cell(cells, 'barcode');
      if (!sku && !barcode) {
        flag(row, at.has('sku') ? 'sku' : 'barcode', 'REQUIRED');
        return;
      }
      wanted.push({ row, sku, barcode, quantity, unitCost });
    });

    const found = await this.prisma.productVariant.findMany({
      where: {
        OR: [
          { sku: { in: wanted.flatMap((item) => (item.sku ? [item.sku] : [])) } },
          { barcode: { in: wanted.flatMap((item) => (item.barcode ? [item.barcode] : [])) } },
        ],
      },
      select: ITEM_SELECT,
    });
    const bySku = new Map(found.map((variant) => [variant.sku.toUpperCase(), itemOf(variant)]));
    const byBarcode = new Map(
      found.flatMap((variant) => (variant.barcode ? [[variant.barcode, itemOf(variant)]] : [])),
    );

    const lines: SheetLine[] = [];
    const seen = new Set<string>();
    for (const want of wanted) {
      const item =
        (want.sku && bySku.get(want.sku)) || (want.barcode && byBarcode.get(want.barcode));
      if (!item) {
        flag(want.row, want.sku ? 'sku' : 'barcode', 'UNKNOWN_ITEM', want.sku || want.barcode);
        continue;
      }
      if (seen.has(item.id)) {
        flag(want.row, want.sku ? 'sku' : 'barcode', 'DUPLICATE_ITEM', item.sku);
        continue;
      }
      seen.add(item.id);
      lines.push({ row: want.row, item, quantity: want.quantity, unitCost: want.unitCost });
    }
    issues.sort((a, b) => a.row - b.row);
    return { lines, issues, rows };
  }

  private async items(): Promise<Item[]> {
    const variants = await this.prisma.productVariant.findMany({
      where: { isActive: true, product: { isActive: true } },
      orderBy: [{ product: { name: 'asc' } }, { position: 'asc' }],
      select: ITEM_SELECT,
    });
    return variants.map(itemOf);
  }

  private async location(id: string): Promise<{ code: string; name: string }> {
    await assertStockLocation(this.prisma, id);
    return this.prisma.location.findUniqueOrThrow({
      where: { id },
      select: { code: true, name: true },
    });
  }
}

const ITEM_SELECT = {
  id: true,
  sku: true,
  barcode: true,
  color: OPTION,
  size: OPTION,
  material: OPTION,
  product: { select: { name: true } },
} as const;

function itemOf(variant: {
  id: string;
  sku: string;
  barcode: string | null;
  color: { name: string } | null;
  size: { name: string } | null;
  material: { name: string } | null;
  product: { name: string };
}): Item {
  return {
    id: variant.id,
    sku: variant.sku,
    barcode: variant.barcode,
    productName: variant.product.name,
    variantLabel: variantLabel(variant),
  };
}
