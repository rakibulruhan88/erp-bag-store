import { describe, expect, it } from 'vitest';
import {
  ageBalance,
  agingBucketOf,
  creditLeft,
  listPriceFor,
  nextTier,
  overCreditLimit,
  tierProblem,
} from './wholesale.js';

const DAY = 86_400_000;
const bag = {
  retailPrice: '1500.00',
  wholesalePrice: '1200.00',
  tiers: [
    { minQuantity: 50, price: '1050.00' },
    { minQuantity: 10, price: '1100.00' },
  ],
};

describe('listPriceFor', () => {
  it('prices retail at retail, whatever the quantity', () => {
    expect(listPriceFor(bag, 'RETAIL', 100)).toBe('1500.00');
  });

  it('prices wholesale at the deepest step reached', () => {
    expect(listPriceFor(bag, 'WHOLESALE', 9)).toBe('1200.00');
    expect(listPriceFor(bag, 'WHOLESALE', 10)).toBe('1100.00');
    expect(listPriceFor(bag, 'WHOLESALE', 75)).toBe('1050.00');
  });

  it('falls back to retail without a wholesale price', () => {
    expect(listPriceFor({ ...bag, wholesalePrice: null, tiers: [] }, 'WHOLESALE', 5)).toBe(
      '1500.00',
    );
  });

  it('never prices a step above a wholesale price lowered later', () => {
    expect(listPriceFor({ ...bag, wholesalePrice: '1080.00' }, 'WHOLESALE', 10)).toBe('1080.00');
  });
});

describe('tierProblem', () => {
  it('wants steps below the wholesale price and cheaper with more pieces', () => {
    expect(tierProblem(bag, bag.tiers)).toBeNull();
    expect(tierProblem(bag, [{ minQuantity: 10, price: '1200' }])).toBe('TIER_NOT_BELOW');
    expect(
      tierProblem(bag, [
        { minQuantity: 10, price: '1050' },
        { minQuantity: 50, price: '1100' },
      ]),
    ).toBe('TIER_ORDER');
  });

  it('measures against retail when there is no wholesale price', () => {
    expect(
      tierProblem({ retailPrice: '950', wholesalePrice: null }, [{ minQuantity: 6, price: '900' }]),
    ).toBeNull();
  });
});

describe('nextTier', () => {
  it('names the next step up', () => {
    expect(nextTier(bag.tiers, 7)).toEqual({ minQuantity: 10, price: '1100.00' });
    expect(nextTier(bag.tiers, 60)).toBeNull();
  });
});

describe('credit limits', () => {
  it('is over only past the limit, never without one', () => {
    expect(overCreditLimit('4000', '1000', '5000')).toBe(false);
    expect(overCreditLimit('4000', '1000.01', '5000')).toBe(true);
    expect(overCreditLimit('900000', '1', null)).toBe(false);
    expect(creditLeft('4200', '5000')).toBe('800.00');
    expect(creditLeft('5200', '5000')).toBe('0.00');
    expect(creditLeft('5200', null)).toBeNull();
  });
});

describe('ageBalance', () => {
  it('buckets by days and counts what is past the credit days', () => {
    const now = new Date('2026-12-13T06:00:00Z');
    const aged = ageBalance(
      [
        { amount: '300', at: now },
        { amount: '150', at: new Date(now.getTime() - 45 * DAY) },
        { amount: '20', at: new Date(now.getTime() - 120 * DAY) },
      ],
      now,
      30,
    );
    expect(aged).toEqual({
      buckets: { current: '300.00', days31to60: '150.00', days61to90: '0.00', over90: '20.00' },
      overdue: '170.00',
      oldestDays: 120,
    });
    expect(ageBalance([], now, null)).toMatchObject({ overdue: '0.00', oldestDays: null });
  });

  it('draws the bucket lines at 30, 60 and 90 days', () => {
    expect([0, 30, 31, 60, 61, 90, 91].map(agingBucketOf)).toEqual([
      'current',
      'current',
      'days31to60',
      'days31to60',
      'days61to90',
      'days61to90',
      'over90',
    ]);
  });
});
