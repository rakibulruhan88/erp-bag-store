import {
  ATTRIBUTE_KINDS,
  BARCODE_PATTERN,
  SKU_PATTERN,
  compareMoney,
  moneySchema,
  type AttributeKind,
  type MediaFile,
  type Product,
  cleanAmount,
} from '@bag-erp/shared';
import type { ErrorKey } from '@/lib/api-error';
import { priceProblem } from '../options';

/**
 * The product editor's working copy. Variants are not typed in one by one:
 * the person picks options (colour, size, material) and their values, and
 * every combination becomes a row. `rows` holds what has been entered for
 * each combination, keyed by it, so toggling a value off and on loses nothing.
 */
export interface Draft {
  name: string;
  description: string;
  categoryId: string;
  brandId: string;
  isActive: boolean;
  media: MediaFile[];
  /** Options in use, in order. The first one groups the variant table. */
  options: OptionDraft[];
  rows: Record<string, RowDraft>;
}

export interface OptionDraft {
  kind: AttributeKind;
  valueIds: string[];
}

export interface RowDraft {
  /** Set when the variant already exists. */
  id: string | null;
  sku: string | null;
  retailPrice: string;
  wholesalePrice: string;
  barcode: string;
  isActive: boolean;
  /** A new combination that will not be made. */
  excluded: boolean;
}

export type Combo = Record<AttributeKind, string | null>;

export interface VariantLine {
  key: string;
  combo: Combo;
  row: RowDraft;
}

export const blankRow = (): RowDraft => ({
  id: null,
  sku: null,
  retailPrice: '',
  wholesalePrice: '',
  barcode: '',
  isActive: true,
  excluded: false,
});

export const comboKey = (combo: Combo): string =>
  ATTRIBUTE_KINDS.map((kind) => combo[kind] ?? '-').join('|');

function comboOf(key: string): Combo {
  const [color, size, material] = key.split('|').map((part) => (part === '-' ? null : part));
  return { COLOR: color ?? null, SIZE: size ?? null, MATERIAL: material ?? null };
}

/** Every combination of the chosen values, the first option varying slowest. */
export function combosOf(options: OptionDraft[]): Combo[] {
  let combos: Combo[] = [{ COLOR: null, SIZE: null, MATERIAL: null }];
  for (const option of options) {
    if (option.valueIds.length > 0) {
      combos = combos.flatMap((combo) =>
        option.valueIds.map((valueId) => ({ ...combo, [option.kind]: valueId })),
      );
    }
  }
  return combos;
}

/**
 * The rows the editor shows: one per combination, then any existing variant
 * that no longer fits the chosen options (it still exists, so it still shows).
 */
export function linesOf(draft: Draft): VariantLine[] {
  const lines = combosOf(draft.options).map((combo) => {
    const key = comboKey(combo);
    return { key, combo, row: draft.rows[key] ?? blankRow() };
  });
  const shown = new Set(lines.map((line) => line.key));
  for (const [key, row] of Object.entries(draft.rows)) {
    if (row.id && !shown.has(key)) {
      lines.push({ key, combo: comboOf(key), row });
    }
  }
  return lines;
}

export const emptyDraft = (): Draft => ({
  name: '',
  description: '',
  categoryId: '',
  brandId: '',
  isActive: true,
  media: [],
  options: [],
  rows: {},
});

export function draftOf(product: Product): Draft {
  const options: OptionDraft[] = [];
  const rows: Record<string, RowDraft> = {};

  for (const variant of product.variants) {
    const combo: Combo = {
      COLOR: variant.color?.id ?? null,
      SIZE: variant.size?.id ?? null,
      MATERIAL: variant.material?.id ?? null,
    };
    for (const kind of ATTRIBUTE_KINDS) {
      const valueId = combo[kind];
      if (valueId) {
        let option = options.find((item) => item.kind === kind);
        if (!option) {
          option = { kind, valueIds: [] };
          options.push(option);
        }
        if (!option.valueIds.includes(valueId)) {
          option.valueIds.push(valueId);
        }
      }
    }
    rows[comboKey(combo)] = {
      id: variant.id,
      sku: variant.sku,
      retailPrice: variant.retailPrice,
      wholesalePrice: variant.wholesalePrice ?? '',
      barcode: variant.barcode ?? '',
      isActive: variant.isActive,
      excluded: false,
    };
  }
  options.sort((a, b) => ATTRIBUTE_KINDS.indexOf(a.kind) - ATTRIBUTE_KINDS.indexOf(b.kind));

  // Combinations the product was saved without were left out on purpose.
  for (const combo of combosOf(options)) {
    rows[comboKey(combo)] ??= { ...blankRow(), excluded: true };
  }

  return {
    name: product.name,
    description: product.description ?? '',
    categoryId: product.category.id,
    brandId: product.brand?.id ?? '',
    isActive: product.isActive,
    media: product.media,
    options,
    rows,
  };
}

const existingOf = (draft: Draft) => linesOf(draft).filter((line) => line.row.id !== null);
const addedOf = (draft: Draft) =>
  linesOf(draft).filter((line) => line.row.id === null && !line.row.excluded);

function samePrice(a: string, b: string): boolean {
  const [left, right] = [
    moneySchema.safeParse(cleanAmount(a)),
    moneySchema.safeParse(cleanAmount(b)),
  ];
  if (left.success && right.success) {
    return compareMoney(left.data, right.data) === 0;
  }
  return a.trim() === b.trim();
}

/** Existing variants whose selling prices differ from what was loaded. */
export function priceChangesOf(draft: Draft, baseline: Draft) {
  return existingOf(draft)
    .filter(({ key, row }) => {
      const was = baseline.rows[key];
      return (
        was !== undefined &&
        (!samePrice(row.retailPrice, was.retailPrice) ||
          !samePrice(row.wholesalePrice, was.wholesalePrice))
      );
    })
    .map(({ row }) => ({
      variantId: row.id as string,
      retailPrice: cleanAmount(row.retailPrice),
      wholesalePrice: cleanAmount(row.wholesalePrice) || null,
    }));
}

/** Everything about the draft except the prices of existing variants, as comparable text. */
export function pageSnapshot(draft: Draft): string {
  return JSON.stringify({
    name: draft.name.trim(),
    description: draft.description.trim(),
    categoryId: draft.categoryId,
    brandId: draft.brandId,
    isActive: draft.isActive,
    media: draft.media.map((item) => item.id),
    existing: existingOf(draft).map(({ key, row }) => [key, row.barcode.trim(), row.isActive]),
    added: addedOf(draft).map(({ key, row }) => [
      key,
      cleanAmount(row.retailPrice),
      cleanAmount(row.wholesalePrice),
      row.barcode.trim(),
    ]),
  });
}

/** What is wrong with the draft, if anything: the first problem a save would hit. */
export function problemOf(draft: Draft, baseline: Draft | null): ErrorKey | null {
  if (draft.name.trim().length < 2) {
    return 'NAME_REQUIRED';
  }
  if (!draft.categoryId) {
    return 'CATEGORY_REQUIRED';
  }
  const existing = existingOf(draft);
  const added = addedOf(draft);
  if (existing.length + added.length === 0) {
    return 'VARIANT_REQUIRED';
  }
  return lineProblemOf(draft, baseline)?.key ?? null;
}

/**
 * The first variant line with a price or barcode problem, so the page can
 * say which colour or size it is instead of leaving the owner to hunt.
 */
export function lineProblemOf(
  draft: Draft,
  baseline: Draft | null,
): { key: ErrorKey; line: VariantLine } | null {
  const repriced = new Set(
    baseline ? priceChangesOf(draft, baseline).map((item) => item.variantId) : [],
  );
  for (const line of [...existingOf(draft), ...addedOf(draft)]) {
    const { row } = line;
    if (row.id === null || repriced.has(row.id)) {
      const problem = priceProblem(cleanAmount(row.retailPrice), cleanAmount(row.wholesalePrice));
      if (problem) {
        return { key: problem, line };
      }
    }
    const barcode = row.barcode.trim();
    if (barcode && (!BARCODE_PATTERN.test(barcode) || SKU_PATTERN.test(barcode))) {
      return { key: 'BARCODE_INVALID', line };
    }
  }
  return null;
}

const detailsOf = (draft: Draft) => ({
  name: draft.name.trim(),
  description: draft.description.trim() || null,
  categoryId: draft.categoryId,
  brandId: draft.brandId || null,
});

const optionsOf = ({ combo, row }: VariantLine) => ({
  colorId: combo.COLOR,
  sizeId: combo.SIZE,
  materialId: combo.MATERIAL,
  barcode: row.barcode.trim() || null,
});

const newVariantOf = (line: VariantLine) => ({
  ...optionsOf(line),
  retailPrice: cleanAmount(line.row.retailPrice),
  wholesalePrice: cleanAmount(line.row.wholesalePrice) || null,
});

export const createBodyOf = (draft: Draft) => ({
  ...detailsOf(draft),
  mediaIds: draft.media.map((item) => item.id),
  variants: addedOf(draft).map(newVariantOf),
});

export const saveBodyOf = (draft: Draft) => ({
  ...detailsOf(draft),
  isActive: draft.isActive,
  mediaIds: draft.media.map((item) => item.id),
  variants: existingOf(draft).map((line) => ({
    ...optionsOf(line),
    id: line.row.id as string,
    isActive: line.row.isActive,
  })),
  newVariants: addedOf(draft).map(newVariantOf),
});

/** The draft with one row changed. */
export function withRow(draft: Draft, key: string, change: Partial<RowDraft>): Draft {
  return {
    ...draft,
    rows: { ...draft.rows, [key]: { ...(draft.rows[key] ?? blankRow()), ...change } },
  };
}

/**
 * The draft with a value added to an option. New combinations start with the
 * price every priced row already shares, if they share one. A product that so
 * far came in one plain kind becomes the first combination instead of
 * standing beside it.
 */
export function withValue(draft: Draft, kind: AttributeKind, valueId: string): Draft {
  const priced = linesOf(draft).filter(
    (line) => !line.row.excluded && cleanAmount(line.row.retailPrice),
  );
  const first = priced[0]?.row;
  const shared =
    first &&
    priced.every(
      ({ row }) =>
        cleanAmount(row.retailPrice) === cleanAmount(first.retailPrice) &&
        cleanAmount(row.wholesalePrice) === cleanAmount(first.wholesalePrice),
    )
      ? { retailPrice: first.retailPrice, wholesalePrice: first.wholesalePrice }
      : null;

  const options = draft.options.map((option) =>
    option.kind === kind && !option.valueIds.includes(valueId)
      ? { ...option, valueIds: [...option.valueIds, valueId] }
      : option,
  );
  const rows = { ...draft.rows };
  const combos = combosOf(options);

  const plainKey = comboKey({ COLOR: null, SIZE: null, MATERIAL: null });
  const plain = rows[plainKey];
  const [only] = combos;
  if (plain && only && combos.length === 1 && comboKey(only) !== plainKey) {
    rows[comboKey(only)] = plain;
    delete rows[plainKey];
  }
  for (const combo of combos) {
    rows[comboKey(combo)] ??= { ...blankRow(), ...shared };
  }
  return { ...draft, options, rows };
}
