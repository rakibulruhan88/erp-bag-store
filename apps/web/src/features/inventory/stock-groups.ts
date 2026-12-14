import type { StockRow } from '@bag-erp/shared';

/** One product on the stock list, with its variants and their sums. */
export type StockGroup = {
  productId: string;
  productName: string;
  variants: StockRow[];
  /** Sum of the variants at each location, by location id. */
  quantities: Record<string, number>;
  /** Locations where at least one variant is at or below its low-stock level. */
  lowAt: Set<string>;
  total: number;
};

/** At or below the low-stock level set for this location (none set: never low). */
export const isLow = (row: StockRow, locationId: string) => {
  const level = row.reorderLevels[locationId];
  return level !== undefined && (row.quantities[locationId] ?? 0) <= level;
};

/**
 * Folds the API's variant rows into products, keeping the API's order. The
 * API pages by product, so a product's variants arrive together.
 */
export function groupStock(rows: StockRow[], locationIds: string[]): StockGroup[] {
  const groups = new Map<string, StockGroup>();
  for (const row of rows) {
    let group = groups.get(row.productId);
    if (!group) {
      group = {
        productId: row.productId,
        productName: row.productName,
        variants: [],
        quantities: {},
        lowAt: new Set(),
        total: 0,
      };
      groups.set(row.productId, group);
    }
    group.variants.push(row);
    group.total += row.total;
    for (const locationId of locationIds) {
      group.quantities[locationId] =
        (group.quantities[locationId] ?? 0) + (row.quantities[locationId] ?? 0);
      if (isLow(row, locationId)) {
        group.lowAt.add(locationId);
      }
    }
  }
  return [...groups.values()];
}

/** Variants at a location that have none left or are running low. */
export const needingStockAt = (group: StockGroup, locationId: string) =>
  group.variants.filter((row) => (row.quantities[locationId] ?? 0) === 0 || isLow(row, locationId))
    .length;
