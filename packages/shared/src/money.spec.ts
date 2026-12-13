import { describe, expect, it } from 'vitest';
import { changePricesSchema, createProductSchema, variantLabel } from './catalog.js';
import {
  addMoney,
  cleanAmount,
  compareMoney,
  isZeroMoney,
  moneySchema,
  multiplyMoney,
  normalizeMoney,
  readAmount,
  readCount,
  subtractMoney,
  toLatinDigits,
  unitProfit,
} from './money.js';

describe('moneySchema', () => {
  it.each(['0', '1250', '1250.5', '1250.50', '999999999999.99'])('accepts %s', (value) => {
    expect(moneySchema.safeParse(value).success).toBe(true);
  });

  it.each(['', '-5', '12.345', '1,250', '12.', '.5', 'abc', '1e3', '1234567890123'])(
    'rejects %s',
    (value) => {
      expect(moneySchema.safeParse(value).success).toBe(false);
    },
  );
});

describe('compareMoney', () => {
  it('compares exactly, where floating point would not', () => {
    expect(compareMoney('0.10', '0.1')).toBe(0);
    expect(compareMoney('1250.50', '1250.5')).toBe(0);
    expect(compareMoney('99999999999.99', '99999999999.98')).toBe(1);
    expect(compareMoney('9', '10')).toBe(-1);
  });
});

describe('normalizeMoney', () => {
  it('always writes two decimals', () => {
    expect(normalizeMoney('1250')).toBe('1250.00');
    expect(normalizeMoney('1250.5')).toBe('1250.50');
    expect(normalizeMoney('0007.05')).toBe('7.05');
  });
});

describe('isZeroMoney', () => {
  it('recognises zero in every spelling', () => {
    expect(isZeroMoney('0')).toBe(true);
    expect(isZeroMoney('0.00')).toBe(true);
    expect(isZeroMoney('0.01')).toBe(false);
  });
});

describe('prices', () => {
  const base = { reason: null };

  it('accept a wholesale price at or below retail', () => {
    expect(
      changePricesSchema.safeParse({ ...base, retailPrice: '1500', wholesalePrice: '1200' })
        .success,
    ).toBe(true);
    expect(
      changePricesSchema.safeParse({ ...base, retailPrice: '1500', wholesalePrice: '1500.00' })
        .success,
    ).toBe(true);
    expect(
      changePricesSchema.safeParse({ ...base, retailPrice: '1500', wholesalePrice: null }).success,
    ).toBe(true);
  });

  it('reject a wholesale price above retail', () => {
    expect(
      changePricesSchema.safeParse({ ...base, retailPrice: '1500', wholesalePrice: '1500.01' })
        .success,
    ).toBe(false);
  });

  it('reject a zero selling price', () => {
    expect(
      changePricesSchema.safeParse({ ...base, retailPrice: '0.00', wholesalePrice: null }).success,
    ).toBe(false);
  });
});

describe('createProductSchema', () => {
  const CATEGORY = '0193a8f0-0000-7000-8000-000000000001';
  const variant = {
    colorId: null,
    sizeId: null,
    materialId: null,
    barcode: null,
    retailPrice: '900',
    wholesalePrice: null,
  };

  it('needs at least one variant', () => {
    const product = { name: 'Travel Bag', description: null, categoryId: CATEGORY, brandId: null };
    expect(createProductSchema.safeParse({ ...product, variants: [] }).success).toBe(false);
    expect(createProductSchema.safeParse({ ...product, variants: [variant] }).success).toBe(true);
  });
});

describe('variantLabel', () => {
  it('joins the options a variant has', () => {
    expect(
      variantLabel({
        color: { id: 'c', name: 'Black' },
        size: null,
        material: { id: 'm', name: 'Leather' },
      }),
    ).toBe('Black / Leather');
    expect(variantLabel({ color: null, size: null, material: null })).toBe('');
  });
});

describe('unitProfit', () => {
  it('gives profit and margin on one unit', () => {
    expect(unitProfit('900', '600')).toEqual({ profit: '300.00', marginPercent: '33.3' });
  });

  it('rounds a four-decimal average cost to paisa', () => {
    expect(unitProfit('1000', '780.5060')).toEqual({ profit: '219.49', marginPercent: '21.9' });
    expect(unitProfit('1000', '780.5050')).toEqual({ profit: '219.50', marginPercent: '21.9' });
  });

  it('shows a loss as negative', () => {
    expect(unitProfit('500', '620')).toEqual({ profit: '-120.00', marginPercent: '-24.0' });
  });

  it('has no margin at a price of zero', () => {
    expect(unitProfit('0', '10')).toEqual({ profit: '-10.00', marginPercent: null });
  });

  it.each([
    ['', '10'],
    ['12.', '10'],
    ['abc', '10'],
    ['100', ''],
  ])('is null for %j and %j', (price, cost) => {
    expect(unitProfit(price, cost)).toBeNull();
  });
});

describe('money arithmetic', () => {
  it('adds, subtracts and multiplies exactly', () => {
    expect(addMoney('0.10', '0.20', '1250.5')).toBe('1250.80');
    expect(subtractMoney('100', '250.25')).toBe('-150.25');
    expect(multiplyMoney('615.35', 7)).toBe('4307.45');
    expect(addMoney()).toBe('0.00');
  });
});

describe('reading typed numbers the way shops write them', () => {
  it.each([
    ['১২৫০', '1250'],
    ['1,250', '1250'],
    ['৳1250', '1250'],
    ['৳ ১,২৫০/-', '1250'],
    ['Tk 1,250.50', '1250.50'],
    ['tk.300', '300'],
    [' 300 ', '300'],
  ])('reads %s as %s', (typed, expected) => {
    expect(readAmount(typed)).toBe(expected);
  });

  it.each(['', '10%', 'abc', '-5', '12.345'])('refuses %s as an amount', (typed) => {
    expect(readAmount(typed)).toBeNull();
  });

  it('reads counts in Bangla or with spaces, and refuses fractions', () => {
    expect(readCount('১২')).toBe(12);
    expect(readCount(' 3 ')).toBe(3);
    expect(readCount('2.5')).toBeNull();
    expect(readCount('')).toBeNull();
  });

  it('turns only Bangla digits into Latin ones', () => {
    expect(toLatinDigits('০১৭১১-২২৩৩৪৪ abc')).toBe('01711-223344 abc');
    expect(cleanAmount('৳ ১,০০০')).toBe('1000');
  });
});
