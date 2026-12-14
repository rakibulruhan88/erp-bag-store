import type { StockRow } from '@bag-erp/shared';
import { describe, expect, it } from 'vitest';
import { groupStock, needingStockAt } from './stock-groups';

const row = (
  productId: string,
  sku: string,
  quantities: Record<string, number>,
  reorderLevels: Record<string, number> = {},
): StockRow => ({
  variantId: sku,
  productId,
  productName: `Bag ${productId}`,
  variantLabel: sku,
  sku,
  quantities,
  reorderLevels,
  total: Object.values(quantities).reduce((sum, qty) => sum + qty, 0),
});

describe('groupStock', () => {
  it('folds variants into their product and adds them up per location', () => {
    const groups = groupStock(
      [
        row('a', 'A-1', { wh: 7, s1: 0 }, { wh: 7 }),
        row('a', 'A-2', { wh: 7, s1: 2 }),
        row('b', 'B-1', { s1: 1 }),
      ],
      ['wh', 's1'],
    );

    expect(groups.map((group) => group.productId)).toEqual(['a', 'b']);
    expect(groups[0]?.quantities).toEqual({ wh: 14, s1: 2 });
    expect(groups[0]?.total).toBe(16);
    expect([...(groups[0]?.lowAt ?? [])]).toEqual(['wh']);
    expect(groups[1]?.quantities).toEqual({ wh: 0, s1: 1 });
  });

  it('counts the variants that are out or low at a location', () => {
    const [group] = groupStock(
      [
        row('a', 'A-1', { s1: 0 }),
        row('a', 'A-2', { s1: 3 }, { s1: 5 }),
        row('a', 'A-3', { s1: 9 }, { s1: 5 }),
      ],
      ['s1'],
    );

    expect(group && needingStockAt(group, 's1')).toBe(2);
  });
});
