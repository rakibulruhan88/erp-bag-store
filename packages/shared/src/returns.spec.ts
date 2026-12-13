import { describe, expect, it } from 'vitest';
import { addMoney } from './money.js';
import { daysSince, isLateReturn, lineShares, returnValue } from './returns.js';

describe('lineShares', () => {
  it('gives each line its own total when there is no bill discount', () => {
    expect(lineShares(['1000.00', '250.00'], '1250.00')).toEqual(['1000.00', '250.00']);
  });

  it('shares a bill discount by value and adds up to the paisa', () => {
    const shares = lineShares(['100.00', '100.00', '100.00'], '200.00');
    expect(shares).toEqual(['66.67', '66.67', '66.66']);
    expect(addMoney(...shares)).toBe('200.00');
  });

  it('handles a free sale', () => {
    expect(lineShares(['0.00', '0.00'], '0.00')).toEqual(['0.00', '0.00']);
  });

  it('always adds up, whatever the split', () => {
    const totals = ['333.33', '0.01', '1250.00', '75.50'];
    for (const total of ['1.00', '999.99', '1658.84', '0.03']) {
      expect(addMoney(...lineShares(totals, total))).toBe(addMoney(total, '0.00'));
    }
  });
});

describe('returnValue', () => {
  it('is the share for the whole line', () => {
    expect(returnValue('1250.00', 1, { quantity: 0, value: '0' }, 1)).toBe('1250.00');
  });

  it('gives back exactly the share piece by piece', () => {
    const share = '100.00';
    const first = returnValue(share, 3, { quantity: 0, value: '0' }, 1);
    const second = returnValue(share, 3, { quantity: 1, value: first }, 1);
    const third = returnValue(share, 3, { quantity: 2, value: addMoney(first, second) }, 1);
    expect([first, second, third]).toEqual(['33.33', '33.34', '33.33']);
    expect(addMoney(first, second, third)).toBe('100.00');
  });

  it('never goes past the line', () => {
    expect(returnValue('90.00', 2, { quantity: 1, value: '45.00' }, 5)).toBe('45.00');
    expect(returnValue('90.00', 2, { quantity: 2, value: '90.00' }, 1)).toBe('0.00');
  });
});

describe('late returns', () => {
  const sold = new Date('2026-12-01T17:30:00Z'); // 11:30 pm on 1 December, shop time

  it('counts days in the shop time', () => {
    expect(daysSince(sold, new Date('2026-12-01T18:30:00Z'))).toBe(1);
    expect(daysSince(sold, new Date('2026-12-01T17:45:00Z'))).toBe(0);
  });

  it('is late only after the days allowed', () => {
    expect(isLateReturn(sold, new Date('2026-12-08T10:00:00Z'), 7)).toBe(false);
    expect(isLateReturn(sold, new Date('2026-12-09T10:00:00Z'), 7)).toBe(true);
    expect(isLateReturn(sold, new Date('2027-12-01T10:00:00Z'), null)).toBe(false);
  });
});
