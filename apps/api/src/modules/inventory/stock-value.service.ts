import { Injectable } from '@nestjs/common';
import {
  compareMoney,
  type StockValue,
  type StockValueFigures,
  type StockValueQuery,
} from '@bag-erp/shared';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { assertStockLocation, stockLocations } from './stock-scope.js';

interface FigureRow {
  key: string | null;
  units: bigint | null;
  costed_units: bigint | null;
  cost_value: string;
  retail_value: string;
  potential_profit: string;
}

const figures = (row: FigureRow | undefined): StockValueFigures => ({
  units: Number(row?.units ?? 0),
  costedUnits: Number(row?.costed_units ?? 0),
  costValue: row?.cost_value ?? '0.00',
  retailValue: row?.retail_value ?? '0.00',
  potentialProfit: row?.potential_profit ?? '0.00',
});

/**
 * What stock is worth. Every sum is worked out in PostgreSQL with NUMERIC,
 * so no amount passes through a floating-point number.
 */
@Injectable()
export class StockValueService {
  constructor(private readonly prisma: PrismaService) {}

  async value(query: StockValueQuery): Promise<StockValue> {
    if (query.locationId) {
      await assertStockLocation(this.prisma, query.locationId);
    }
    const atLocation = query.locationId
      ? Prisma.sql`AND level.location_id = ${query.locationId}::uuid`
      : Prisma.empty;

    const sums = (key: Prisma.Sql, joins: Prisma.Sql = Prisma.empty) =>
      this.prisma.$queryRaw<FigureRow[]>`
        SELECT ${key} AS key,
          sum(level.qty_on_hand) AS units,
          coalesce(sum(level.qty_on_hand) FILTER (WHERE variant.avg_cost IS NOT NULL), 0) AS costed_units,
          round(coalesce(sum(level.qty_on_hand * variant.avg_cost), 0), 2)::text AS cost_value,
          round(coalesce(sum(level.qty_on_hand * variant.retail_price), 0), 2)::text AS retail_value,
          round(coalesce(
            sum(level.qty_on_hand * (variant.retail_price - variant.avg_cost))
              FILTER (WHERE variant.avg_cost IS NOT NULL), 0), 2)::text AS potential_profit
        FROM stock_levels AS level
        JOIN product_variants AS variant ON variant.id = level.variant_id
        ${joins}
        WHERE level.qty_on_hand > 0 ${atLocation}
        GROUP BY 1`;

    // Goods on the way, valued at the average cost when they were sent.
    const inTransit = query.locationId
      ? Promise.resolve(null)
      : this.prisma.$queryRaw<FigureRow[]>`
          SELECT NULL::text AS key,
            sum(line.dispatched) AS units,
            coalesce(sum(line.dispatched) FILTER (WHERE line.unit_cost IS NOT NULL), 0) AS costed_units,
            round(coalesce(sum(line.dispatched * line.unit_cost), 0), 2)::text AS cost_value,
            round(coalesce(sum(line.dispatched * variant.retail_price), 0), 2)::text AS retail_value,
            round(coalesce(
              sum(line.dispatched * (variant.retail_price - line.unit_cost))
                FILTER (WHERE line.unit_cost IS NOT NULL), 0), 2)::text AS potential_profit
          FROM stock_transfer_lines AS line
          JOIN stock_transfers AS transfer ON transfer.id = line.transfer_id
          JOIN product_variants AS variant ON variant.id = line.variant_id
          WHERE transfer.status = 'DISPATCHED' AND line.dispatched > 0`;

    const [totals, byLocation, byCategory, locations, transit] = await Promise.all([
      sums(Prisma.sql`NULL::text`),
      sums(Prisma.sql`level.location_id::text`),
      sums(
        Prisma.sql`coalesce(category.parent_id, category.id)::text`,
        Prisma.sql`JOIN products AS product ON product.id = variant.product_id
                   JOIN categories AS category ON category.id = product.category_id`,
      ),
      stockLocations(this.prisma),
      inTransit,
    ]);

    const categoryNames = new Map(
      (
        await this.prisma.category.findMany({
          where: { id: { in: byCategory.flatMap((row) => (row.key ? [row.key] : [])) } },
          select: { id: true, name: true },
        })
      ).map((category) => [category.id, category.name]),
    );
    const locationRows = new Map(byLocation.map((row) => [row.key, row]));

    return {
      totals: figures(totals[0]),
      byLocation: locations
        .filter((location) => !query.locationId || location.id === query.locationId)
        .map((location) => ({
          ...figures(locationRows.get(location.id)),
          location: { id: location.id, code: location.code, name: location.name },
        })),
      byCategory: byCategory
        .flatMap((row) =>
          row.key
            ? [{ ...figures(row), categoryId: row.key, name: categoryNames.get(row.key) ?? '' }]
            : [],
        )
        .sort((a, b) => compareMoney(b.retailValue, a.retailValue) || a.name.localeCompare(b.name)),
      inTransit: transit ? figures(transit[0]) : null,
    };
  }
}
