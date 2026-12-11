import { describe, expect, it } from 'vitest';
import { formatDuration, formatMoney, formatNumber } from './format';

describe('formatMoney', () => {
  it('uses Latin digits and lakh grouping in English', () => {
    expect(formatMoney(1250000.5, 'en')).toBe('৳12,50,000.50');
  });

  it('uses Bangla digits and lakh grouping in Bangla', () => {
    const formatted = formatMoney(1250000.5, 'bn');
    expect(formatted).toContain('১২,৫০,০০০.৫০');
    expect(formatted).toContain('৳');
  });

  it('formats a decimal string without losing precision', () => {
    expect(formatMoney('99999999999.99', 'en')).toBe('৳99,99,99,99,999.99');
  });

  it('always shows two decimals', () => {
    expect(formatMoney(40, 'en')).toBe('৳40.00');
  });
});

describe('formatNumber', () => {
  it('follows the language', () => {
    expect(formatNumber(125000, 'en')).toBe('1,25,000');
    expect(formatNumber(125000, 'bn')).toBe('১,২৫,০০০');
  });
});

describe('formatDuration', () => {
  it('shows hours and minutes for long durations', () => {
    expect(formatDuration(7500, 'en')).toBe('2 hours 5 minutes');
  });

  it('shows minutes and seconds under an hour', () => {
    expect(formatDuration(125, 'en')).toBe('2 minutes 5 seconds');
  });

  it('shows only seconds under a minute', () => {
    expect(formatDuration(42, 'en')).toBe('42 seconds');
  });

  it('is written in Bangla for Bangla', () => {
    expect(formatDuration(7500, 'bn')).toBe('২ ঘন্টা ৫ মিনিট');
  });
});
