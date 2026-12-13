import { Prisma } from '../../generated/prisma/client.js';
import { landedUnitCosts } from './landed-cost.js';

const d = (value: string | number) => new Prisma.Decimal(value);
const costs = (lines: Array<[number, number]>, discount: number, transport: number): string[] =>
  landedUnitCosts(
    lines.map(([quantity, price]) => ({ quantity, unitPrice: d(price) })),
    d(discount),
    d(transport),
  ).map((cost) => cost.toFixed(4));

describe('landedUnitCosts', () => {
  it('is the price when there is no discount or transport', () => {
    expect(costs([[10, 600]], 0, 0)).toEqual(['600.0000']);
  });

  it('shares transport by value', () => {
    // 10 × 600 = 6000 and 5 × 1200 = 6000: each carries half of 300.
    expect(
      costs(
        [
          [10, 600],
          [5, 1200],
        ],
        0,
        300,
      ),
    ).toEqual(['615.0000', '1230.0000']);
  });

  it('takes a discount off by value', () => {
    // 6000 of 8000 carries three quarters of the 400 off.
    expect(
      costs(
        [
          [10, 600],
          [4, 500],
        ],
        400,
        0,
      ),
    ).toEqual(['570.0000', '475.0000']);
  });

  it('keeps four decimals', () => {
    expect(costs([[3, 100]], 0, 100)).toEqual(['133.3333']);
  });

  it('adds back up to the bill within rounding', () => {
    const lines: Array<[number, number]> = [
      [7, 333],
      [11, 129],
      [2, 1999],
    ];
    const total = landedUnitCosts(
      lines.map(([quantity, price]) => ({ quantity, unitPrice: d(price) })),
      d(250),
      d(410),
    ).reduce((sum, cost, index) => sum.add(cost.mul(lines[index]?.[0] ?? 0)), d(0));
    // 2331 + 1419 + 3998 = 7748, less 250, plus 410.
    expect(total.sub(7908).abs().lessThan(0.01)).toBe(true);
  });

  it('shares by quantity when everything was free', () => {
    expect(
      costs(
        [
          [2, 0],
          [3, 0],
        ],
        0,
        50,
      ),
    ).toEqual(['10.0000', '10.0000']);
  });
});
