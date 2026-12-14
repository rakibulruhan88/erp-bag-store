import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type AuthUser,
  hasGlobalPermission,
  type MovementPage,
  type MovementQuery,
  PERMISSIONS,
  type ProductStock,
  type SetReorderLevelInput,
  type StockLevelPage,
  type StockLevelQuery,
  type StockQuantities,
  type StockQuantitiesQuery,
  toOffset,
  toPage,
  variantLabel,
} from '@bag-erp/shared';
import { rejection } from '../../common/errors/reject.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { InventoryService } from './inventory.service.js';
import { assertAt, assertStockLocation, stockLocations, visibleLocations } from './stock-scope.js';

const OPTION = { select: { name: true } } as const;
const VARIANT = {
  id: true,
  sku: true,
  color: OPTION,
  size: OPTION,
  material: OPTION,
  product: { select: { id: true, name: true } },
} satisfies Prisma.ProductVariantSelect;

/**
 * Reading stock: what is where, what is running low, and how it got there.
 * Quantities at every location are open to anyone who may see stock, since a
 * salesman must know whether the shop next door has a bag. The history of a
 * location, and costs, are not.
 */
@Injectable()
export class StockQueryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly inventory: InventoryService,
  ) {}

  async levels(query: StockLevelQuery): Promise<StockLevelPage> {
    const locations = await stockLocations(this.prisma);
    const atLocation = query.locationId ? { locationId: query.locationId } : {};
    const statusFilter: Prisma.ProductVariantWhereInput =
      query.status === 'low'
        ? {
            stockLevels: {
              some: {
                ...atLocation,
                reorderLevel: { not: null },
                qtyOnHand: { lte: this.prisma.stockLevel.fields.reorderLevel },
              },
            },
          }
        : query.status === 'out'
          ? query.locationId
            ? { stockLevels: { none: { locationId: query.locationId, qtyOnHand: { gt: 0 } } } }
            : { stockLevels: { none: { qtyOnHand: { gt: 0 } } } }
          : {};
    const where: Prisma.ProductVariantWhereInput = {
      AND: [
        { isActive: true, product: { isActive: true } },
        statusFilter,
        query.search
          ? {
              OR: [
                { sku: { contains: query.search, mode: 'insensitive' } },
                { barcode: query.search },
                { product: { name: { contains: query.search, mode: 'insensitive' } } },
                { product: { code: { contains: query.search, mode: 'insensitive' } } },
              ],
            }
          : {},
      ],
    };

    // A page holds whole products, so a product's variants never split
    // across two pages: the screen folds them under one product row.
    const productWhere: Prisma.ProductWhereInput = { variants: { some: where } };
    const [products, total] = await this.prisma.$transaction([
      this.prisma.product.findMany({
        where: productWhere,
        select: { id: true },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        ...toOffset(query),
      }),
      this.prisma.product.count({ where: productWhere }),
    ]);
    const variants = await this.prisma.productVariant.findMany({
      where: { AND: [where, { productId: { in: products.map((product) => product.id) } }] },
      select: {
        ...VARIANT,
        stockLevels: { select: { locationId: true, qtyOnHand: true, reorderLevel: true } },
      },
      orderBy: [{ product: { name: 'asc' } }, { productId: 'asc' }, { position: 'asc' }],
    });

    return {
      ...toPage(
        variants.map((variant) => {
          const quantities: Record<string, number> = {};
          const reorderLevels: Record<string, number> = {};
          for (const level of variant.stockLevels) {
            quantities[level.locationId] = level.qtyOnHand;
            if (level.reorderLevel !== null) {
              reorderLevels[level.locationId] = level.reorderLevel;
            }
          }
          return {
            variantId: variant.id,
            productId: variant.product.id,
            productName: variant.product.name,
            variantLabel: variantLabel(variant),
            sku: variant.sku,
            quantities,
            reorderLevels,
            total: variant.stockLevels.reduce((sum, level) => sum + level.qtyOnHand, 0),
          };
        }),
        total,
        query,
      ),
      locations,
    };
  }

  /**
   * How many of each variant are at one location. Quantities everywhere are
   * open to anyone who may see stock, as on the stock list.
   */
  async quantities(query: StockQuantitiesQuery): Promise<StockQuantities> {
    await assertStockLocation(this.prisma, query.locationId);
    const rows = await this.prisma.stockLevel.findMany({
      where: { locationId: query.locationId, variantId: { in: query.variantIds } },
      select: { variantId: true, qtyOnHand: true },
    });
    return {
      quantities: Object.fromEntries(rows.map((row) => [row.variantId, row.qtyOnHand])),
    };
  }

  async product(actor: AuthUser, productId: string): Promise<ProductStock> {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      select: {
        variants: {
          select: {
            ...VARIANT,
            avgCost: true,
            stockLevels: { select: { locationId: true, qtyOnHand: true } },
          },
          orderBy: { position: 'asc' },
        },
      },
    });
    if (!product) {
      throw rejection(HttpStatus.NOT_FOUND, 'PRODUCT_NOT_FOUND', 'No such product');
    }
    const seesCost = hasGlobalPermission(actor, PERMISSIONS.COST_VIEW);
    return {
      locations: await stockLocations(this.prisma),
      variants: product.variants.map((variant) => ({
        variantId: variant.id,
        sku: variant.sku,
        variantLabel: variantLabel(variant),
        quantities: Object.fromEntries(
          variant.stockLevels.map((level) => [level.locationId, level.qtyOnHand]),
        ),
        total: variant.stockLevels.reduce((sum, level) => sum + level.qtyOnHand, 0),
        ...(seesCost ? { avgCost: variant.avgCost?.toFixed(2) ?? null } : {}),
      })),
    };
  }

  async movements(actor: AuthUser, query: MovementQuery): Promise<MovementPage> {
    const visible = visibleLocations(actor);
    const where: Prisma.StockMovementWhereInput = {
      AND: [
        visible ? { locationId: visible } : {},
        query.locationId ? { locationId: query.locationId } : {},
        query.variantId ? { variantId: query.variantId } : {},
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.stockMovement.findMany({
        where,
        select: {
          id: true,
          createdAt: true,
          kind: true,
          quantity: true,
          qtyAfter: true,
          unitCost: true,
          referenceType: true,
          referenceId: true,
          createdById: true,
          location: { select: { id: true, code: true, name: true } },
          variant: { select: VARIANT },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...toOffset(query),
      }),
      this.prisma.stockMovement.count({ where }),
    ]);

    const numbers = await this.documentNumbers(rows);
    const people = new Map(
      (
        await this.prisma.user.findMany({
          where: { id: { in: rows.flatMap((row) => row.createdById ?? []) } },
          select: { id: true, fullName: true },
        })
      ).map((row) => [row.id, row]),
    );
    const seesCost = hasGlobalPermission(actor, PERMISSIONS.COST_VIEW);

    return toPage(
      rows.map((row) => ({
        id: row.id,
        createdAt: row.createdAt.toISOString(),
        kind: row.kind,
        quantity: row.quantity,
        qtyAfter: row.qtyAfter,
        location: row.location,
        variant: {
          id: row.variant.id,
          sku: row.variant.sku,
          productName: row.variant.product.name,
          variantLabel: variantLabel(row.variant),
        },
        reference:
          row.referenceType && row.referenceId
            ? {
                type: row.referenceType,
                id: row.referenceId,
                label: numbers.get(row.referenceId) ?? row.referenceType,
              }
            : null,
        by: (row.createdById && people.get(row.createdById)) || null,
        ...(seesCost ? { unitCost: row.unitCost?.toFixed(2) ?? null } : {}),
      })),
      total,
      query,
    );
  }

  async setReorderLevel(
    actor: AuthUser,
    locationId: string,
    variantId: string,
    input: SetReorderLevelInput,
  ): Promise<void> {
    assertAt(actor, PERMISSIONS.STOCK_ADJUST, locationId);
    await assertStockLocation(this.prisma, locationId);
    const variant = await this.prisma.productVariant.findUnique({
      where: { id: variantId },
      select: { sku: true },
    });
    if (!variant) {
      throw rejection(HttpStatus.NOT_FOUND, 'VARIANT_NOT_FOUND', 'No such variant');
    }
    await this.inventory.setReorderLevel(locationId, variantId, input.reorderLevel);
    await this.audit.record({
      action: 'stock.reorder_level',
      actorUserId: actor.id,
      entityType: 'variant',
      entityId: variantId,
      locationId,
      after: { sku: variant.sku, reorderLevel: input.reorderLevel },
    });
  }

  /**
   * The number of each document that moved stock (INV-00012, TRF-00003, …),
   * so the history shows it instead of the document's kind.
   */
  private async documentNumbers(
    rows: Array<{ referenceType: string | null; referenceId: string | null }>,
  ): Promise<Map<string, string>> {
    const idsOf = (type: string) =>
      rows.flatMap((row) =>
        row.referenceType === type && row.referenceId ? [row.referenceId] : [],
      );
    const select = { id: true, number: true } as const;
    const found = await Promise.all([
      this.prisma.stockAdjustment.findMany({
        where: { id: { in: idsOf('stock_adjustment') } },
        select,
      }),
      this.prisma.sale.findMany({ where: { id: { in: idsOf('sale') } }, select }),
      this.prisma.saleReturn.findMany({ where: { id: { in: idsOf('sale_return') } }, select }),
      this.prisma.stockTransfer.findMany({
        where: { id: { in: idsOf('stock_transfer') } },
        select,
      }),
      this.prisma.goodsReceipt.findMany({ where: { id: { in: idsOf('goods_receipt') } }, select }),
      this.prisma.purchaseReturn.findMany({
        where: { id: { in: idsOf('purchase_return') } },
        select,
      }),
      this.prisma.productionReceipt.findMany({
        where: { id: { in: idsOf('production_receipt') } },
        select,
      }),
    ]);
    return new Map(found.flat().map((row) => [row.id, row.number]));
  }
}
