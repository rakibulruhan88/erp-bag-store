import {
  BARCODE_PATTERN,
  compareMoney,
  isZeroMoney,
  moneySchema,
  normalizeMoney,
  SKU_PATTERN,
  type ImportIssue,
  type ImportIssueCode,
} from '@bag-erp/shared';
import { fieldOf, IMPORT_COLUMNS, REQUIRED_COLUMNS, type ImportField } from './import-format.js';

/** What one cell may hold once read. Numbers arrive as the text the file stores. */
export type ImportCell = string | number | boolean | Date | null;

export interface ParsedVariant {
  row: number;
  color: string | null;
  size: string | null;
  material: string | null;
  retailPrice: string;
  wholesalePrice: string | null;
  barcode: string | null;
}

export interface ParsedProduct {
  /** The row of its first variant, where its details are read from. */
  row: number;
  name: string;
  category: string;
  subCategory: string | null;
  brand: string | null;
  description: string | null;
  variants: ParsedVariant[];
}

export interface ParsedFile {
  products: ParsedProduct[];
  issues: ImportIssue[];
  missingColumns: string[];
  ignoredColumns: string[];
}

const MAX_VARIANTS = 200;
const LIMITS: Partial<Record<ImportField, number>> = {
  name: 150,
  category: 100,
  subCategory: 100,
  brand: 100,
  description: 2000,
  color: 100,
  size: 100,
  material: 100,
};

const BANGLA_DIGITS = '০১২৩৪৫৬৭৮৯';

/** A cell as trimmed text, with Bangla digits made Latin; `''` when empty. */
export function textOf(cell: ImportCell | undefined): string {
  if (cell === null || cell === undefined) {
    return '';
  }
  if (cell instanceof Date) {
    return cell.toISOString();
  }
  return String(cell)
    .replace(/[০-৯]/g, (digit) => String(BANGLA_DIGITS.indexOf(digit)))
    .replace(/\s+/g, ' ')
    .trim();
}

/** "1,500", "৳ 1500.50" and "1500" all mean the same price. */
export function moneyOf(text: string): string | null {
  const parsed = moneySchema.safeParse(text.replace(/[,\s৳]/g, '').replace(/^tk\.?/i, ''));
  return parsed.success ? normalizeMoney(parsed.data) : null;
}

const keyOf = (text: string) => text.toLowerCase();

/**
 * Reads the rows of an import file into products and their variants, and
 * lists everything wrong with them that can be seen without the database.
 * Rows with the same product name are the variants of one product; its
 * category, brand and description are read from its first row.
 */
export function parseImport(rows: ImportCell[][]): ParsedFile {
  const [titles = [], ...body] = rows;
  const columns = new Map<ImportField, number>();
  const ignoredColumns: string[] = [];
  titles.forEach((cell, index) => {
    const title = textOf(cell);
    if (!title) {
      return;
    }
    const field = fieldOf(title);
    if (field && !columns.has(field)) {
      columns.set(field, index);
    } else {
      ignoredColumns.push(title);
    }
  });
  const missingColumns = REQUIRED_COLUMNS.filter((field) => !columns.has(field)).map(
    (field) => IMPORT_COLUMNS[field],
  );
  if (missingColumns.length > 0) {
    return { products: [], issues: [], missingColumns, ignoredColumns };
  }

  const issues: ImportIssue[] = [];
  const report = (row: number, field: ImportField | null, issue: ImportIssueCode, value = '') =>
    issues.push({
      row,
      column: field ? IMPORT_COLUMNS[field] : null,
      issue,
      value: value ? value.slice(0, 80) : null,
    });

  const products = new Map<string, ParsedProduct>();
  const barcodes = new Map<string, number>();

  body.forEach((cells, index) => {
    const row = index + 2;
    const read = (field: ImportField) => {
      const column = columns.get(field);
      return column === undefined ? '' : textOf(cells[column]);
    };
    const values = Object.fromEntries(
      (Object.keys(IMPORT_COLUMNS) as ImportField[]).map((field) => [field, read(field)]),
    ) as Record<ImportField, string>;
    if (Object.values(values).every((value) => value === '')) {
      return;
    }

    let fine = true;
    const fail = (field: ImportField | null, issue: ImportIssueCode, value = '') => {
      report(row, field, issue, value);
      fine = false;
    };
    for (const [field, limit] of Object.entries(LIMITS) as Array<[ImportField, number]>) {
      if (values[field].length > limit) {
        fail(field, 'TOO_LONG', values[field]);
      }
    }

    if (!values.name) {
      fail('name', 'REQUIRED');
      return;
    }
    if (values.name.length < 2) {
      fail('name', 'TOO_SHORT', values.name);
    }
    let product = products.get(keyOf(values.name));
    if (!product) {
      if (!values.category) {
        fail('category', 'REQUIRED');
      }
      product = {
        row,
        name: values.name,
        category: values.category,
        subCategory: values.subCategory || null,
        brand: values.brand || null,
        description: values.description || null,
        variants: [],
      };
      products.set(keyOf(values.name), product);
    } else {
      // Later rows may leave the product's details empty, but not contradict them.
      const own: Array<[ImportField, string | null]> = [
        ['category', product.category],
        ['subCategory', product.subCategory],
        ['brand', product.brand],
      ];
      for (const [field, first] of own) {
        if (values[field] && keyOf(values[field]) !== keyOf(first ?? '')) {
          fail(field, 'CONFLICTING_VALUE', values[field]);
        }
      }
    }

    const retailPrice = moneyOf(values.retailPrice);
    if (!values.retailPrice) {
      fail('retailPrice', 'REQUIRED');
    } else if (retailPrice === null) {
      fail('retailPrice', 'INVALID_PRICE', values.retailPrice);
    } else if (isZeroMoney(retailPrice)) {
      fail('retailPrice', 'ZERO_PRICE', values.retailPrice);
    }
    const wholesalePrice = values.wholesalePrice ? moneyOf(values.wholesalePrice) : null;
    if (values.wholesalePrice && wholesalePrice === null) {
      fail('wholesalePrice', 'INVALID_PRICE', values.wholesalePrice);
    } else if (wholesalePrice && retailPrice && compareMoney(wholesalePrice, retailPrice) > 0) {
      fail('wholesalePrice', 'WHOLESALE_ABOVE_RETAIL', values.wholesalePrice);
    }

    const barcode = values.barcode || null;
    if (barcode) {
      if (!BARCODE_PATTERN.test(barcode)) {
        fail('barcode', 'INVALID_BARCODE', barcode);
      } else if (SKU_PATTERN.test(barcode)) {
        fail('barcode', 'BARCODE_LIKE_SKU', barcode);
      } else if (barcodes.has(barcode)) {
        fail('barcode', 'DUPLICATE_BARCODE', barcode);
      } else {
        barcodes.set(barcode, row);
      }
    }

    const combination = [values.color, values.size, values.material].map(keyOf).join('|');
    if (
      product.variants.some(
        (variant) =>
          [variant.color ?? '', variant.size ?? '', variant.material ?? ''].map(keyOf).join('|') ===
          combination,
      )
    ) {
      fail(
        null,
        'DUPLICATE_VARIANT',
        [values.color, values.size, values.material].filter(Boolean).join(' / '),
      );
    }
    if (product.variants.length >= MAX_VARIANTS) {
      fail('name', 'TOO_MANY_VARIANTS', values.name);
    }

    if (fine && retailPrice) {
      product.variants.push({
        row,
        color: values.color || null,
        size: values.size || null,
        material: values.material || null,
        retailPrice,
        wholesalePrice,
        barcode,
      });
    }
  });

  return {
    products: [...products.values()],
    issues,
    missingColumns: [],
    ignoredColumns,
  };
}
