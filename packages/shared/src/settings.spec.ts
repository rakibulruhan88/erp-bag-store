import { describe, expect, it } from 'vitest';
import { brandInitials } from './settings.js';

describe('brandInitials', () => {
  it('takes the first letter of the first two words', () => {
    expect(brandInitials('Bag Store ERP')).toBe('BS');
    expect(brandInitials('  alifa   leather house ')).toBe('AL');
  });

  it('takes one letter from a single word', () => {
    expect(brandInitials('Alifaleather')).toBe('A');
  });

  it('works with Bangla names', () => {
    expect(brandInitials('আলিফা লেদার')).toBe('আল');
  });

  it('is empty for an empty name', () => {
    expect(brandInitials('   ')).toBe('');
  });
});
