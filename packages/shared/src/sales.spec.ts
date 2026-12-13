import { describe, expect, it } from 'vitest';
import {
  belowMinimum,
  bestPromotion,
  discountWithinLimit,
  priceSale,
  promoDiscountFor,
  roundDownBy,
} from './sales.js';

describe('priceSale', () => {
  it('adds lines, takes line and bill discounts off, exactly', () => {
    const priced = priceSale(
      [
        { unitPrice: '950.00', quantity: 2, discount: '100' },
        { unitPrice: '1250.50', quantity: 1, discount: '0' },
      ],
      '50.50',
    );
    expect(priced).toEqual({
      ok: true,
      sale: {
        gross: '3150.50',
        promoDiscount: '0.00',
        afterPromo: '3150.50',
        lineTotals: ['1800.00', '1250.50'],
        lineDiscount: '100.00',
        subtotal: '3050.50',
        billDiscount: '50.50',
        discount: '150.50',
        total: '3000.00',
      },
    });
  });

  it('refuses a discount bigger than what it applies to', () => {
    expect(priceSale([{ unitPrice: '100', quantity: 1, discount: '100.01' }], '0')).toMatchObject({
      ok: false,
      problem: 'LINE_DISCOUNT_TOO_BIG',
      line: 0,
    });
    expect(priceSale([{ unitPrice: '100', quantity: 1, discount: '0' }], '100.01')).toMatchObject({
      ok: false,
      problem: 'BILL_DISCOUNT_TOO_BIG',
    });
  });
});

describe('discountWithinLimit', () => {
  const limit = { allowed: true, percent: '5', amount: '200' };
  it('holds to both the share and the amount', () => {
    expect(discountWithinLimit('1000', '50', limit)).toBe(true);
    expect(discountWithinLimit('1000', '50.01', limit)).toBe(false);
    expect(discountWithinLimit('10000', '200', limit)).toBe(true);
    expect(discountWithinLimit('10000', '201', limit)).toBe(false);
  });
  it('allows no discount without the right, and any without limits', () => {
    expect(discountWithinLimit('1000', '1', { allowed: false, percent: null, amount: null })).toBe(
      false,
    );
    expect(discountWithinLimit('1000', '0', { allowed: false, percent: null, amount: null })).toBe(
      true,
    );
    expect(discountWithinLimit('1000', '999', { allowed: true, percent: null, amount: null })).toBe(
      true,
    );
  });
  it('reads a share with decimals', () => {
    expect(
      discountWithinLimit('1000', '125', { allowed: true, percent: '12.5', amount: null }),
    ).toBe(true);
    expect(
      discountWithinLimit('1000', '125.01', { allowed: true, percent: '12.5', amount: null }),
    ).toBe(false);
  });
});

describe('roundDownBy', () => {
  it('gives the discount that brings the total to a round figure', () => {
    expect(roundDownBy('1437.50', 10)).toBe('7.50');
    expect(roundDownBy('1437.50', 50)).toBe('37.50');
    expect(roundDownBy('1437.50', 100)).toBe('37.50');
    expect(roundDownBy('1400.00', 100)).toBe('0.00');
  });
});

describe('promotions and lowest prices', () => {
  it('takes a promotion off before the seller discount, and holds the limit to what is left', () => {
    const priced = priceSale(
      [
        {
          unitPrice: '1000',
          quantity: 2,
          promoDiscount: promoDiscountFor('1000', 2, '10'),
          discount: '0',
        },
      ],
      '90',
    );
    expect(priced).toMatchObject({
      ok: true,
      sale: { gross: '2000.00', promoDiscount: '200.00', afterPromo: '1800.00', total: '1710.00' },
    });
    // 90 is 5% of 1800 (what is left after the promotion), not of 2000.
    if (priced.ok) {
      expect(
        discountWithinLimit(priced.sale.afterPromo, '90', {
          allowed: true,
          percent: '5',
          amount: null,
        }),
      ).toBe(true);
    }
  });

  it('rounds a promotion to the paisa', () => {
    expect(promoDiscountFor('999.99', 1, '12.5')).toBe('125.00');
  });

  it('finds the lines a sale would take below their lowest price', () => {
    const priced = priceSale(
      [
        { unitPrice: '1000', quantity: 1, discount: '0' },
        { unitPrice: '500', quantity: 2, discount: '0' },
      ],
      '200',
    );
    if (!priced.ok) {
      throw new Error('priced');
    }
    // Bill discount 200 of 2000: each line loses 10%. 1000 → 900; 1000 → 900 for two.
    expect(
      belowMinimum(
        [
          { minPrice: '900', quantity: 1, unitPrice: '1000' },
          { minPrice: '460', quantity: 2, unitPrice: '500' },
        ],
        priced.sale,
      ),
    ).toEqual([1]);
  });

  it('does not count a promotion against the lowest price, only the seller discount', () => {
    const promo = promoDiscountFor('950', 1, '10');
    const line = { unitPrice: '950', quantity: 1, promoDiscount: promo, discount: '0' };
    const floor = [{ minPrice: '900', quantity: 1, unitPrice: '950', promoDiscount: promo }];
    const plain = priceSale([line], '0');
    const more = priceSale([line], '1');
    if (!plain.ok || !more.ok) {
      throw new Error('priced');
    }
    // 950 less 10% is 855, under 900: allowed, the promotion is the shop's choice.
    expect(belowMinimum(floor, plain.sale)).toEqual([]);
    // Any discount from the seller on top of it is not.
    expect(belowMinimum(floor, more.sale)).toEqual([0]);
  });

  it('picks the best promotion for an item', () => {
    const promotions = [
      { id: 'a', percent: '5', productId: null, categoryId: null },
      { id: 'b', percent: '10', productId: null, categoryId: 'parent' },
      { id: 'c', percent: '8', productId: 'p', categoryId: null },
    ];
    expect(bestPromotion(promotions, { id: 'p', categoryIds: ['child', 'parent'] })?.id).toBe('b');
    expect(bestPromotion(promotions, { id: 'q', categoryIds: ['other'] })?.id).toBe('a');
  });
});
