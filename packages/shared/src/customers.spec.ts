import { describe, expect, it } from 'vitest';
import { createCustomerSchema, normalizeBdPhone } from './customers.js';
import { createSaleSchema } from './sales.js';

describe('normalizeBdPhone', () => {
  it.each([
    ['01712345678', '01712345678'],
    ['017 1234-5678', '01712345678'],
    ['+8801712345678', '01712345678'],
    ['8801712345678', '01712345678'],
    ['(017) 12345678', '01712345678'],
    ['০১৭১২-৩৪৫৬৭৮', '01712345678'],
  ])('reads %s as %s', (input, expected) => {
    expect(normalizeBdPhone(input)).toBe(expected);
  });

  it.each(['0171234567', '017123456789', '01212345678', '1712345678', 'abc', ''])(
    'refuses %s',
    (input) => {
      expect(normalizeBdPhone(input)).toBeNull();
    },
  );
});

describe('createCustomerSchema', () => {
  it('stores the number in its one form', () => {
    const parsed = createCustomerSchema.parse({
      name: ' Karim ',
      phone: '+880 1812-345678',
      address: null,
      note: null,
      kind: 'RETAIL',
      openingBalance: '0',
    });
    expect(parsed.phone).toBe('01812345678');
    expect(parsed.name).toBe('Karim');
  });
});

describe('createSaleSchema and credit', () => {
  const base = {
    idempotencyKey: '0190a0a0-0000-7000-8000-000000000001',
    locationId: '0190a0a0-0000-7000-8000-000000000002',
    lines: [{ variantId: '0190a0a0-0000-7000-8000-000000000003', quantity: 1, discount: '0' }],
    billDiscount: '0',
    cashTendered: null,
    expectedTotal: '1000',
    note: null,
  };

  it('needs a customer for credit', () => {
    const result = createSaleSchema.safeParse({
      ...base,
      payments: [{ method: 'CREDIT', amount: '1000', reference: null }],
    });
    expect(result.success).toBe(false);
  });

  it('takes credit with a customer', () => {
    const result = createSaleSchema.safeParse({
      ...base,
      customerId: '0190a0a0-0000-7000-8000-000000000004',
      payments: [
        { method: 'CASH', amount: '400', reference: null },
        { method: 'CREDIT', amount: '600', reference: null },
      ],
    });
    expect(result.success).toBe(true);
  });
});
