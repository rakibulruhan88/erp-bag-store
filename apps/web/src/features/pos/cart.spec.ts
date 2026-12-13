import type { VariantSearchHit } from '@bag-erp/shared';
import { describe, expect, it } from 'vitest';
import { addToCart, setQuantity, settle, totalsOf, type PaymentLine } from './cart';

const hit = (id: string, price: string): VariantSearchHit =>
  ({
    id,
    sku: `SKU-${id}`,
    barcode: null,
    retailPrice: price,
    wholesalePrice: null,
    color: { id: 'c', name: 'Black' },
    size: null,
    material: null,
    position: 1,
    isActive: true,
    minPrice: null,
    tiers: [],
    product: { id: `p-${id}`, code: 'P00001', name: 'School Bag', categoryIds: ['c'] },
  }) as unknown as VariantSearchHit;

const unlimited = { allowed: true, percent: null, amount: null };

/** 1500 retail, 1200 wholesale, 1100 each from 10 pieces. */
const wholesaleBag = (): VariantSearchHit => ({
  ...hit('w', '1500'),
  wholesalePrice: '1200',
  tiers: [{ minQuantity: 10, price: '1100' }],
});
const pay = (method: PaymentLine['method'], amount = ''): PaymentLine => ({
  key: method,
  method,
  amount,
  reference: '',
});

describe('the cart', () => {
  it('adds one to the line when the same item is scanned again', () => {
    let lines = addToCart([], hit('a', '1500'));
    lines = addToCart(lines, hit('b', '950'));
    lines = addToCart(lines, hit('a', '1500'));
    expect(lines.map((line) => [line.variantId, line.quantity])).toEqual([
      ['a', 2],
      ['b', 1],
    ]);
  });

  it('ignores a quantity that is not a whole number above zero', () => {
    const lines = addToCart([], hit('a', '1500'));
    expect(setQuantity(lines, 'a', 0)).toBe(lines);
    expect(setQuantity(lines, 'a', 2.5)).toBe(lines);
    expect(setQuantity(lines, 'a', 3)[0]?.quantity).toBe(3);
  });

  it('totals the lines and holds the discount to the limit', () => {
    const lines = [{ ...addToCart([], hit('a', '1500'))[0]!, quantity: 2, discount: '100' }];
    expect(totalsOf(lines, '', unlimited)).toMatchObject({
      problem: null,
      sale: { gross: '3000.00', total: '2900.00' },
    });
    expect(totalsOf(lines, '', { allowed: true, percent: '3', amount: null }).problem).toBe(
      'DISCOUNT_OVER_LIMIT',
    );
    expect(totalsOf(lines, 'abc', unlimited).problem).toBe('BAD_AMOUNT');
  });

  it('applies the best running promotion, and stops at a lowest price', () => {
    const lines = [{ ...addToCart([], hit('a', '1000'))[0]!, minPrice: '880' }];
    const promotions = [{ id: 'x', name: 'Eid', percent: '10', productId: null, categoryId: 'c' }];
    const withPromotion = totalsOf(lines, '', unlimited, promotions);
    expect(withPromotion.sale).toMatchObject({ promoDiscount: '100.00', total: '900.00' });
    expect(withPromotion.promotions[0]?.id).toBe('x');
    expect(totalsOf(lines, '30', unlimited, promotions)).toMatchObject({
      problem: 'BELOW_MIN_PRICE',
      below: [0],
    });
  });
});

describe('payments', () => {
  it('lets the first line take what is left, and works out the change', () => {
    expect(settle('1450.00', [pay('CASH')], '2000')).toMatchObject({
      amounts: ['1450.00'],
      left: '0.00',
      cash: '1450.00',
      change: '550.00',
      problem: null,
    });
  });

  it('splits between methods', () => {
    expect(settle('1450.00', [pay('CASH'), pay('BKASH', '1000')], '')).toMatchObject({
      amounts: ['450.00', '1000'],
      cash: '450.00',
      change: null,
      problem: null,
    });
  });

  it('reads cash typed above the bill as money handed over, the rest as change', () => {
    expect(settle('1250.00', [pay('CASH', '1500')], '')).toMatchObject({
      amounts: ['1250.00'],
      left: '0.00',
      cash: '1250.00',
      tendered: '1500',
      change: '250.00',
      problem: null,
    });
    // With a bKash part, the cash pays what is left of the bill.
    expect(settle('1250.00', [pay('BKASH', '250'), pay('CASH', '1500')], '')).toMatchObject({
      amounts: ['250', '1000.00'],
      tendered: '1500',
      change: '500.00',
      problem: null,
    });
    // The cash received box, when filled, still says what was handed over.
    expect(settle('1250.00', [pay('CASH', '1500')], '2000')).toMatchObject({
      tendered: '2000',
      change: '750.00',
    });
  });

  it('still refuses too much on a card or bKash, or cash when nothing is left to pay', () => {
    expect(settle('1250.00', [pay('BKASH', '1500')], '').problem).toBe('OVERPAID');
    expect(settle('1250.00', [pay('CARD', '1250'), pay('CASH', '100')], '').problem).toBe(
      'OVERPAID',
    );
  });

  it('says when too little or too much is paid, or too little cash handed over', () => {
    expect(settle('1450.00', [pay('CARD', '1000')], '').problem).toBe('UNDERPAID');
    expect(settle('1450.00', [pay('CASH'), pay('CARD', '1500')], '').problem).toBe('OVERPAID');
    expect(settle('1450.00', [pay('CASH')], '1000').problem).toBe('CASH_SHORT');
  });
});

describe('wholesale prices at the counter', () => {
  const promo = [{ id: 'eid', name: 'Eid', percent: '10', productId: 'p-w', categoryId: null }];

  it('prices a wholesale customer at the wholesale price and its quantity steps', () => {
    let lines = addToCart([], wholesaleBag());
    expect(totalsOf(lines, '', unlimited, [], 'WHOLESALE').sale?.total).toBe('1200.00');
    lines = setQuantity(lines, 'w', 12);
    const totals = totalsOf(lines, '', unlimited, [], 'WHOLESALE');
    expect(totals.prices).toEqual(['1100']);
    expect(totals.sale?.total).toBe('13200.00');
  });

  it('keeps retail and its promotions for everyone else, and no promotion on wholesale', () => {
    const lines = addToCart([], wholesaleBag());
    expect(totalsOf(lines, '', unlimited, promo, 'RETAIL').sale?.total).toBe('1350.00');
    expect(totalsOf(lines, '', unlimited, promo, 'WHOLESALE').sale?.total).toBe('1200.00');
  });

  it('sells at a typed price on wholesale only, and refuses one that is not an amount', () => {
    const typed = addToCart([], wholesaleBag()).map((line) => ({ ...line, typedPrice: '১১৫০' }));
    expect(totalsOf(typed, '', unlimited, [], 'WHOLESALE').sale?.total).toBe('1150.00');
    expect(totalsOf(typed, '', unlimited, [], 'RETAIL').sale?.total).toBe('1500.00');
    const bad = typed.map((line) => ({ ...line, typedPrice: 'abc' }));
    expect(totalsOf(bad, '', unlimited, [], 'WHOLESALE').problem).toBe('BAD_AMOUNT');
  });
});
