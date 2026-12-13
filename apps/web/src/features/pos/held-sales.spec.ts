import { describe, expect, it } from 'vitest';
import { EMPTY_CART, hold, MAX_HELD, parseCart, parseHeld, type HeldSale } from './held-sales';

const line = {
  variantId: 'v',
  productId: 'p',
  name: 'School Bag',
  kind: 'Black',
  sku: 'P00001-01',
  unitPrice: '1500.00',
  quantity: 2,
  discount: '',
  categoryIds: ['c'],
  minPrice: null,
};
const customer = {
  id: 'c1',
  code: 'CUS-00001',
  name: 'Karim',
  phone: '01712345678',
  balance: '500.00',
};

describe('held sales', () => {
  it('keeps the newest first, and refuses an eleventh instead of dropping one', () => {
    let list: HeldSale[] = [];
    for (let index = 0; index < MAX_HELD; index += 1) {
      list = hold(list, [{ ...line, quantity: index + 1 }], '') ?? list;
    }
    expect(list).toHaveLength(MAX_HELD);
    expect(list[0]?.lines[0]?.quantity).toBe(MAX_HELD);
    expect(hold(list, [line], '')).toBeNull();
  });

  it('keeps the customer, and reads back only what has the right shape', () => {
    const list = hold([], [line], '50', customer) ?? [];
    expect(list[0]?.customer).toEqual(customer);
    expect(parseHeld(JSON.parse(JSON.stringify(list)))).toEqual(list);
    expect(parseHeld([{ id: 'x' }])).toBeNull();
    expect(parseHeld('nonsense')).toBeNull();
  });
});

describe('the open cart', () => {
  it('reads back a stored cart, with or without a customer', () => {
    const cart = { billDiscount: '20', lines: [line], customer };
    expect(parseCart(JSON.parse(JSON.stringify(cart)))).toEqual(cart);
    expect(parseCart({ ...cart, customer: null })).toEqual({ ...cart, customer: null });
    expect(parseCart(EMPTY_CART)).toEqual(EMPTY_CART);
    expect(parseCart({ lines: 'x' })).toBeNull();
  });
});
