import { Injectable } from '@nestjs/common';
import {
  type AuthUser,
  hasGlobalPermission,
  PERMISSIONS,
  type RestockList,
  type RestockQuery,
  variantLabel,
} from '@bag-erp/shared';
import { sheetBuffer } from '../../common/spreadsheet/write-sheet.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { assertAt, assertStockLocation } from '../inventory/stock-scope.js';
import { datedFileName } from '../transfers/transfers.service.js';

const OPTION = { select: { name: true } } as const;

interface Need {
  variant_id: string;
  on_hand: number;
  reorder_level: number | null;
  sold30: number;
  on_order: number;
  suggested: number;
}

/**
 * What a place should buy: items at or below their low-stock level, or with
 * less on the shelf than a month of sales. The suggestion fills up to twice
 * the low-stock level, or a month of sales if that is more, less what is
 * held and what is already on order.
 */
@Injectable()
export class RestockService {
  constructor(private readonly prisma: PrismaService) {}

  async list(actor: AuthUser, query: RestockQuery): Promise<RestockList> {
    assertAt(actor, PERMISSIONS.STOCK_VIEW, query.locationId);
    assertAt(actor, PERMISSIONS.PURCHASE_VIEW, query.locationId);
    await assertStockLocation(this.prisma, query.locationId);
    const location = await this.prisma.location.findUniqueOrThrow({
      where: { id: query.locationId },
      select: { id: true, code: true, name: true },
    });

    const needs = await this.prisma.$queryRaw<Need[]>`
      WITH sold AS (
        SELECT variant_id, -sum(quantity)::int AS sold
        FROM stock_movements
        WHERE location_id = ${query.locationId}::uuid AND kind = 'SALE'
          AND created_at >= now() - interval '30 days'
        GROUP BY variant_id
      ), ordered AS (
        SELECT line.variant_id, sum(line.quantity - line.received)::int AS on_order
        FROM purchase_order_lines AS line
        JOIN purchase_orders AS po ON po.id = line.order_id
        WHERE po.location_id = ${query.locationId}::uuid AND po.status IN ('ORDERED', 'PARTIAL')
        GROUP BY line.variant_id
      ), base AS (
        SELECT variant.id AS variant_id,
               coalesce(level.qty_on_hand, 0) AS on_hand,
               level.reorder_level,
               coalesce(sold.sold, 0) AS sold30,
               coalesce(ordered.on_order, 0) AS on_order
        FROM product_variants AS variant
        JOIN products AS product ON product.id = variant.product_id
        LEFT JOIN stock_levels AS level
          ON level.variant_id = variant.id AND level.location_id = ${query.locationId}::uuid
        LEFT JOIN sold ON sold.variant_id = variant.id
        LEFT JOIN ordered ON ordered.variant_id = variant.id
        WHERE variant.is_active AND product.is_active
          AND (level.reorder_level IS NOT NULL OR sold.sold > 0)
      )
      SELECT variant_id::text, on_hand, reorder_level, sold30, on_order,
             greatest(0, greatest(coalesce(reorder_level, 0) * 2, sold30) - on_hand - on_order)::int AS suggested
      FROM base
      WHERE on_hand <= coalesce(reorder_level, -1) OR on_hand < sold30`;

    const ids = needs.map((need) => need.variant_id);
    const [variants, lastBought] = await Promise.all([
      this.prisma.productVariant.findMany({
        where: { id: { in: ids } },
        select: {
          id: true,
          sku: true,
          barcode: true,
          color: OPTION,
          size: OPTION,
          material: OPTION,
          product: { select: { name: true } },
        },
      }),
      ids.length === 0
        ? Promise.resolve([])
        : this.prisma.$queryRaw<
            Array<{
              variant_id: string;
              supplier_id: string;
              supplier_name: string;
              received_at: Date;
              landed_unit_cost: Prisma.Decimal;
            }>
          >`
            SELECT DISTINCT ON (line.variant_id)
                   line.variant_id::text, receipt.supplier_id::text, supplier.name AS supplier_name,
                   receipt.received_at, line.landed_unit_cost
            FROM goods_receipt_lines AS line
            JOIN goods_receipts AS receipt ON receipt.id = line.receipt_id
            JOIN suppliers AS supplier ON supplier.id = receipt.supplier_id
            WHERE receipt.status = 'POSTED'
              AND line.variant_id IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))})
            ORDER BY line.variant_id, receipt.received_at DESC`,
    ]);
    const byId = new Map(variants.map((variant) => [variant.id, variant]));
    const last = new Map(lastBought.map((row) => [row.variant_id, row]));
    const seesCost = hasGlobalPermission(actor, PERMISSIONS.COST_VIEW);

    const rows = needs
      .flatMap((need) => {
        const variant = byId.get(need.variant_id);
        if (!variant) {
          return [];
        }
        const bought = last.get(need.variant_id);
        if (query.supplierId && bought?.supplier_id !== query.supplierId) {
          return [];
        }
        return [
          {
            variantId: variant.id,
            productName: variant.product.name,
            variantLabel: variantLabel(variant),
            sku: variant.sku,
            barcode: variant.barcode,
            onHand: need.on_hand,
            reorderLevel: need.reorder_level,
            onOrder: need.on_order,
            sold30: need.sold30,
            suggested: need.suggested,
            lastPurchase: bought
              ? {
                  supplier: { id: bought.supplier_id, name: bought.supplier_name },
                  at: bought.received_at.toISOString(),
                  ...(seesCost
                    ? { unitCost: new Prisma.Decimal(bought.landed_unit_cost).toFixed(2) }
                    : {}),
                }
              : null,
          },
        ];
      })
      .sort(
        (a, b) =>
          (a.lastPurchase?.supplier.name ?? '￿').localeCompare(
            b.lastPurchase?.supplier.name ?? '￿',
          ) ||
          a.productName.localeCompare(b.productName) ||
          a.sku.localeCompare(b.sku),
      );
    return { location, rows };
  }

  /** The same list as a sheet, to send to a supplier or keep. */
  async sheet(actor: AuthUser, query: RestockQuery): Promise<{ file: Buffer; fileName: string }> {
    const list = await this.list(actor, query);
    const file = await sheetBuffer(
      'To restock',
      [
        { title: 'Product', width: 30 },
        { title: 'Variant', width: 18 },
        { title: 'SKU', width: 13 },
        { title: 'Barcode', width: 18 },
        { title: 'On hand', width: 10 },
        { title: 'Low-stock level', width: 15 },
        { title: 'On order', width: 10 },
        { title: 'Sold in 30 days', width: 15 },
        { title: 'Suggested', width: 11, fillIn: true },
        { title: 'Last supplier', width: 22 },
      ],
      list.rows.map((row) => [
        row.productName,
        row.variantLabel || null,
        row.sku,
        row.barcode,
        row.onHand,
        row.reorderLevel,
        row.onOrder,
        row.sold30,
        row.suggested,
        row.lastPurchase?.supplier.name ?? null,
      ]),
    );
    return { file, fileName: datedFileName(`to-restock-${list.location.code.toLowerCase()}`) };
  }
}
