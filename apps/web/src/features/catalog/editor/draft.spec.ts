import type { Product } from '@bag-erp/shared';
import { describe, expect, it } from 'vitest';
import {
  combosOf,
  createBodyOf,
  draftOf,
  emptyDraft,
  linesOf,
  pageSnapshot,
  priceChangesOf,
  problemOf,
  saveBodyOf,
} from './draft';

const option = (id: string, name: string) => ({ id, name });
const [black, blue, large, medium] = [
  option('c-black', 'Black'),
  option('c-blue', 'Blue'),
  option('s-large', 'Large'),
  option('s-medium', 'Medium'),
];

const variant = (
  id: string,
  color: typeof black | null,
  size: typeof large | null,
): Product['variants'][number] => ({
  id,
  sku: `P00001-${id}`,
  barcode: null,
  color,
  size,
  material: null,
  retailPrice: '1500.00',
  wholesalePrice: null,
  minPrice: null,
  tiers: [],
  isActive: true,
});

const product = (variants: Product['variants']): Product => ({
  id: 'p1',
  code: 'P00001',
  name: 'Classic Backpack',
  description: null,
  category: { id: 'cat', name: 'Backpack', parentName: null },
  brand: null,
  isActive: true,
  variants,
  media: [],
});

describe('combosOf', () => {
  it('makes every combination, the first option varying slowest', () => {
    const combos = combosOf([
      { kind: 'COLOR', valueIds: ['black', 'blue'] },
      { kind: 'SIZE', valueIds: ['L', 'M'] },
    ]);

    expect(combos.map((combo) => `${combo.COLOR}/${combo.SIZE}`)).toEqual([
      'black/L',
      'black/M',
      'blue/L',
      'blue/M',
    ]);
  });

  it('is the one plain variant when no option has a value', () => {
    expect(combosOf([{ kind: 'COLOR', valueIds: [] }])).toEqual([
      { COLOR: null, SIZE: null, MATERIAL: null },
    ]);
  });
});

describe('a new product', () => {
  it('sends every combination that has not been left out', () => {
    const draft = emptyDraft();
    draft.name = 'Tote';
    draft.categoryId = 'cat';
    draft.options = [{ kind: 'COLOR', valueIds: ['black', 'blue'] }];
    draft.rows['black|-|-'] = { ...linesOf(draft)[0]!.row, retailPrice: '900' };
    draft.rows['blue|-|-'] = { ...linesOf(draft)[1]!.row, retailPrice: '950', excluded: true };

    expect(problemOf(draft, null)).toBeNull();
    expect(createBodyOf(draft).variants).toEqual([
      {
        colorId: 'black',
        sizeId: null,
        materialId: null,
        barcode: null,
        retailPrice: '900',
        wholesalePrice: null,
      },
    ]);
  });

  it('names the first thing that is wrong', () => {
    const draft = emptyDraft();
    expect(problemOf(draft, null)).toBe('NAME_REQUIRED');
    draft.name = 'Tote';
    expect(problemOf(draft, null)).toBe('CATEGORY_REQUIRED');
    draft.categoryId = 'cat';
    expect(problemOf(draft, null)).toBe('INVALID_AMOUNT');
    draft.rows['-|-|-'] = { ...linesOf(draft)[0]!.row, retailPrice: '900', wholesalePrice: '950' };
    expect(problemOf(draft, null)).toBe('WHOLESALE_ABOVE_RETAIL');
    draft.rows['-|-|-'] = { ...draft.rows['-|-|-']!, wholesalePrice: '', barcode: 'x' };
    expect(problemOf(draft, null)).toBe('BARCODE_INVALID');
    draft.rows['-|-|-'] = { ...draft.rows['-|-|-']!, barcode: 'p00042-01' };
    expect(problemOf(draft, null)).toBe('BARCODE_INVALID');
    draft.rows['-|-|-'] = { ...draft.rows['-|-|-']!, barcode: '8901234567890' };
    expect(problemOf(draft, null)).toBeNull();
  });
});

describe('an existing product', () => {
  const saved = product([variant('01', black, large), variant('02', blue, medium)]);

  it('opens with its options and leaves out combinations it never had', () => {
    const draft = draftOf(saved);

    expect(draft.options).toEqual([
      { kind: 'COLOR', valueIds: ['c-black', 'c-blue'] },
      { kind: 'SIZE', valueIds: ['s-large', 's-medium'] },
    ]);
    const lines = linesOf(draft);
    expect(lines.map((line) => [line.row.sku, line.row.excluded])).toEqual([
      ['P00001-01', false],
      [null, true],
      [null, true],
      ['P00001-02', false],
    ]);
    // Saving it untouched adds nothing.
    expect(saveBodyOf(draft).newVariants).toEqual([]);
    expect(saveBodyOf(draft).variants.map((item) => item.id)).toEqual(['01', '02']);
  });

  it('keeps showing a variant that no longer fits the options', () => {
    const draft = draftOf(product([variant('01', null, null), variant('02', black, null)]));

    expect(linesOf(draft).map((line) => line.row.sku)).toEqual(['P00001-02', 'P00001-01']);
  });

  it('tells a price change from other changes', () => {
    const baseline = draftOf(saved);
    const draft = draftOf(saved);
    const key = 'c-black|s-large|-';

    // The same amount written differently is not a change.
    draft.rows[key] = { ...draft.rows[key]!, retailPrice: '1500' };
    expect(priceChangesOf(draft, baseline)).toEqual([]);
    expect(pageSnapshot(draft)).toBe(pageSnapshot(baseline));

    draft.rows[key] = { ...draft.rows[key]!, retailPrice: '1650', barcode: 'BLK-L-01' };
    expect(priceChangesOf(draft, baseline)).toEqual([
      { variantId: '01', retailPrice: '1650', wholesalePrice: null },
    ]);
    expect(pageSnapshot(draft)).not.toBe(pageSnapshot(baseline));
    // The page save never carries prices of existing variants.
    expect(JSON.stringify(saveBodyOf(draft).variants)).not.toContain('1650');
  });

  it('checks a price only when it was changed', () => {
    const baseline = draftOf(saved);
    const draft = draftOf(saved);
    draft.rows['c-black|s-large|-'] = { ...draft.rows['c-black|s-large|-']!, retailPrice: '0' };

    expect(problemOf(draft, baseline)).toBe('INVALID_AMOUNT');
  });
});
