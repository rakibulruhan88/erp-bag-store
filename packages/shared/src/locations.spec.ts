import { describe, expect, it } from 'vitest';
import { createLocationSchema } from './locations.js';

const base = { name: 'Store 4', type: 'STORE', mark: null, phone: '', address: '' };

describe('createLocationSchema', () => {
  it('writes the code in capitals', () => {
    expect(createLocationSchema.parse({ ...base, code: ' s4 ' }).code).toBe('S4');
  });

  it('takes a letter, then up to nine letters or digits', () => {
    expect(createLocationSchema.safeParse({ ...base, code: 'WH2' }).success).toBe(true);
    expect(createLocationSchema.safeParse({ ...base, code: '4S' }).success).toBe(false);
    expect(createLocationSchema.safeParse({ ...base, code: 'S-4' }).success).toBe(false);
    expect(createLocationSchema.safeParse({ ...base, code: 'ABCDEFGHIJK' }).success).toBe(false);
  });

  it('adds stores, warehouses and factories, never another head office', () => {
    expect(createLocationSchema.safeParse({ ...base, code: 'F2', type: 'FACTORY' }).success).toBe(
      true,
    );
    expect(
      createLocationSchema.safeParse({ ...base, code: 'HQ2', type: 'HEAD_OFFICE' }).success,
    ).toBe(false);
  });
});
