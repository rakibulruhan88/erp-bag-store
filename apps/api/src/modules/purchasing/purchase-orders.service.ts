import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type AuthUser,
  hasGlobalPermission,
  hasPermission,
  PERMISSIONS,
  type PurchaseOrder,
  type PurchaseOrderPage,
  type PurchaseOrderQuery,
  type PurchaseOrderStatus,
  type PurchaseOrderSummary,
  type SavePurchaseOrderInput,
  toOffset,
  toPage,
  variantLabel,
} from '@bag-erp/shared';
import { rejection } from '../../common/errors/reject.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { CountersService } from '../catalog/counters.service.js';
import { assertAt, assertStockLocation } from '../inventory/stock-scope.js';
import { dateOf, dayOf, money, purchaseLocations } from './purchasing-scope.js';

const OPTION = { select: { name: true } } as const;

const SUMMARY_SELECT = {
  id: true,
  number: true,
  status: true,
  expectedOn: true,
  createdAt: true,
  createdById: true,
  supplier: { select: { id: true, code: true, name: true } },
  location: { select: { id: true, code: true, name: true } },
  lines: { select: { quantity: true, received: true, unitPrice: true } },
} satisfies Prisma.PurchaseOrderSelect;
type SummaryRow = Prisma.PurchaseOrderGetPayload<{ select: typeof SUMMARY_SELECT }>;

const notFound = () => rejection(HttpStatus.NOT_FOUND, 'ORDER_NOT_FOUND', 'No such purchase order');
const REFERENCE = 'purchase_order';

/**
 * Orders placed with suppliers. A draft can be changed; a placed order is
 * received against (in parts if need be), closed short when the rest will
 * not come, or cancelled while nothing has arrived.
 */
@Injectable()
export class PurchaseOrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly counters: CountersService,
  ) {}

  async list(actor: AuthUser, query: PurchaseOrderQuery): Promise<PurchaseOrderPage> {
    const where: Prisma.PurchaseOrderWhereInput = {
      AND: [
        { locationId: purchaseLocations(actor) ?? {} },
        query.status ? { status: query.status } : {},
        query.open ? { status: { in: ['ORDERED', 'PARTIAL'] } } : {},
        query.supplierId ? { supplierId: query.supplierId } : {},
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.purchaseOrder.findMany({
        where,
        select: SUMMARY_SELECT,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...toOffset(query),
      }),
      this.prisma.purchaseOrder.count({ where }),
    ]);
    const people = await this.people(rows.map((row) => row.createdById));
    const seesCost = hasGlobalPermission(actor, PERMISSIONS.COST_VIEW);
    return toPage(
      rows.map((row) => this.summary(row, people, seesCost)),
      total,
      query,
    );
  }

  async get(actor: AuthUser, id: string): Promise<PurchaseOrder> {
    const row = await this.prisma.purchaseOrder.findUnique({
      where: { id },
      select: {
        ...SUMMARY_SELECT,
        locationId: true,
        note: true,
        orderedAt: true,
        receipts: {
          select: { id: true, number: true, receivedAt: true, status: true },
          orderBy: { receivedAt: 'asc' },
        },
        lines: {
          select: {
            id: true,
            variantId: true,
            quantity: true,
            received: true,
            unitPrice: true,
            variant: {
              select: {
                sku: true,
                color: OPTION,
                size: OPTION,
                material: OPTION,
                product: { select: { name: true } },
              },
            },
          },
          orderBy: { id: 'asc' },
        },
      },
    });
    if (!row || !hasPermission(actor, PERMISSIONS.PURCHASE_VIEW, row.locationId)) {
      throw notFound();
    }
    const people = await this.people([row.createdById]);
    const seesCost = hasGlobalPermission(actor, PERMISSIONS.COST_VIEW);
    const orders = hasPermission(actor, PERMISSIONS.PURCHASE_ORDER, row.locationId);
    const receivedAny = row.lines.some((line) => line.received > 0);
    return {
      ...this.summary(row, people, seesCost),
      note: row.note,
      orderedAt: row.orderedAt?.toISOString() ?? null,
      lines: row.lines.map((line) => ({
        lineId: line.id,
        variantId: line.variantId,
        productName: line.variant.product.name,
        variantLabel: variantLabel(line.variant),
        sku: line.variant.sku,
        quantity: line.quantity,
        received: line.received,
        ...(seesCost ? { unitPrice: money(line.unitPrice) } : {}),
      })),
      receipts: row.receipts.map((receipt) => ({
        ...receipt,
        receivedAt: receipt.receivedAt.toISOString(),
      })),
      can: {
        edit: orders && row.status === 'DRAFT',
        place: orders && row.status === 'DRAFT',
        receive:
          ['ORDERED', 'PARTIAL'].includes(row.status) &&
          hasPermission(actor, PERMISSIONS.PURCHASE_RECEIVE, row.locationId),
        close: orders && row.status === 'PARTIAL',
        cancel: orders && (row.status === 'DRAFT' || (row.status === 'ORDERED' && !receivedAny)),
      },
    };
  }

  async create(actor: AuthUser, input: SavePurchaseOrderInput): Promise<PurchaseOrder> {
    await this.check(actor, input);
    const id = await this.prisma.$transaction(async (tx) => {
      const number = `PO-${String(await this.counters.next('purchase_order', tx)).padStart(5, '0')}`;
      const created = await tx.purchaseOrder.create({
        data: {
          number,
          supplierId: input.supplierId,
          locationId: input.locationId,
          expectedOn: input.expectedOn ? dateOf(input.expectedOn) : null,
          note: input.note,
          status: input.place ? 'ORDERED' : 'DRAFT',
          orderedAt: input.place ? new Date() : null,
          createdById: actor.id,
          lines: { create: input.lines.map(lineData) },
        },
        select: { id: true },
      });
      await this.audit.record(
        {
          action: input.place ? 'purchase.order_place' : 'purchase.order_draft',
          actorUserId: actor.id,
          entityType: REFERENCE,
          entityId: created.id,
          locationId: input.locationId,
          after: { number, supplierId: input.supplierId, lines: input.lines.length },
        },
        tx,
      );
      return created.id;
    });
    return this.get(actor, id);
  }

  /** Replaces a draft's details and lines; `place` also places it. */
  async update(actor: AuthUser, id: string, input: SavePurchaseOrderInput): Promise<PurchaseOrder> {
    await this.check(actor, input);
    await this.prisma.$transaction(async (tx) => {
      const order = await this.lock(tx, actor, id);
      if (order.status !== 'DRAFT') {
        throw rejection(HttpStatus.CONFLICT, 'ORDER_NOT_DRAFT', 'Only a draft can be changed');
      }
      await tx.purchaseOrderLine.deleteMany({ where: { orderId: id } });
      await tx.purchaseOrder.update({
        where: { id },
        data: {
          supplierId: input.supplierId,
          locationId: input.locationId,
          expectedOn: input.expectedOn ? dateOf(input.expectedOn) : null,
          note: input.note,
          status: input.place ? 'ORDERED' : 'DRAFT',
          orderedAt: input.place ? new Date() : null,
          lines: { create: input.lines.map(lineData) },
        },
      });
      await this.audit.record(
        {
          action: input.place ? 'purchase.order_place' : 'purchase.order_draft',
          actorUserId: actor.id,
          entityType: REFERENCE,
          entityId: id,
          locationId: input.locationId,
          after: { number: order.number, lines: input.lines.length },
        },
        tx,
      );
    });
    return this.get(actor, id);
  }

  async place(actor: AuthUser, id: string): Promise<PurchaseOrder> {
    return this.move(actor, id, ['DRAFT'], 'ORDERED', 'purchase.order_place');
  }

  /** The rest of a partly received order will not come. */
  async close(actor: AuthUser, id: string): Promise<PurchaseOrder> {
    return this.move(actor, id, ['PARTIAL'], 'CLOSED', 'purchase.order_close');
  }

  async cancel(actor: AuthUser, id: string): Promise<PurchaseOrder> {
    return this.move(actor, id, ['DRAFT', 'ORDERED'], 'CANCELLED', 'purchase.order_cancel');
  }

  private async move(
    actor: AuthUser,
    id: string,
    from: PurchaseOrderStatus[],
    to: PurchaseOrderStatus,
    action: string,
  ): Promise<PurchaseOrder> {
    await this.prisma.$transaction(async (tx) => {
      const order = await this.lock(tx, actor, id);
      if (!from.includes(order.status)) {
        throw rejection(
          HttpStatus.CONFLICT,
          'ORDER_STATUS',
          `A ${order.status.toLowerCase()} order cannot be ${to.toLowerCase()}`,
        );
      }
      if (to === 'CANCELLED') {
        const received = await tx.purchaseOrderLine.count({
          where: { orderId: id, received: { gt: 0 } },
        });
        if (received > 0) {
          throw rejection(
            HttpStatus.CONFLICT,
            'ORDER_STATUS',
            'Goods have arrived on this order; close it instead',
          );
        }
      }
      await tx.purchaseOrder.update({
        where: { id },
        data: { status: to, ...(to === 'ORDERED' ? { orderedAt: new Date() } : {}) },
      });
      await this.audit.record(
        {
          action,
          actorUserId: actor.id,
          entityType: REFERENCE,
          entityId: id,
          locationId: order.locationId,
          after: { number: order.number, status: to },
        },
        tx,
      );
    });
    return this.get(actor, id);
  }

  /** Locks an order the actor may change at its location. */
  private async lock(
    tx: Prisma.TransactionClient,
    actor: AuthUser,
    id: string,
  ): Promise<{ status: PurchaseOrderStatus; locationId: string; number: string }> {
    const rows = await tx.$queryRaw<
      Array<{ status: PurchaseOrderStatus; location_id: string; number: string }>
    >`
      SELECT status::text AS status, location_id::text, number FROM purchase_orders
      WHERE id = ${id}::uuid FOR UPDATE`;
    const row = rows[0];
    if (!row || !hasPermission(actor, PERMISSIONS.PURCHASE_VIEW, row.location_id)) {
      throw notFound();
    }
    assertAt(actor, PERMISSIONS.PURCHASE_ORDER, row.location_id);
    return { status: row.status, locationId: row.location_id, number: row.number };
  }

  private async check(actor: AuthUser, input: SavePurchaseOrderInput): Promise<void> {
    assertAt(actor, PERMISSIONS.PURCHASE_ORDER, input.locationId);
    await assertStockLocation(this.prisma, input.locationId);
    const supplier = await this.prisma.supplier.findUnique({
      where: { id: input.supplierId },
      select: { isActive: true },
    });
    if (!supplier?.isActive) {
      throw rejection(HttpStatus.BAD_REQUEST, 'SUPPLIER_NOT_FOUND', 'No such active supplier');
    }
    const found = await this.prisma.productVariant.count({
      where: { id: { in: input.lines.map((line) => line.variantId) } },
    });
    if (found !== input.lines.length) {
      throw rejection(HttpStatus.BAD_REQUEST, 'VARIANT_NOT_FOUND', 'A chosen item does not exist');
    }
  }

  private summary(
    row: SummaryRow,
    people: Map<string, { id: string; fullName: string }>,
    seesCost: boolean,
  ): PurchaseOrderSummary {
    const total = row.lines.reduce(
      (sum, line) => sum.add(line.unitPrice.mul(line.quantity)),
      new Prisma.Decimal(0),
    );
    return {
      id: row.id,
      number: row.number,
      supplier: row.supplier,
      location: row.location,
      status: row.status,
      expectedOn: row.expectedOn ? dayOf(row.expectedOn) : null,
      lineCount: row.lines.length,
      orderedUnits: row.lines.reduce((sum, line) => sum + line.quantity, 0),
      receivedUnits: row.lines.reduce((sum, line) => sum + line.received, 0),
      ...(seesCost ? { total: money(total) } : {}),
      createdAt: row.createdAt.toISOString(),
      createdBy: people.get(row.createdById) ?? null,
    };
  }

  private async people(ids: string[]): Promise<Map<string, { id: string; fullName: string }>> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.user.findMany({
      where: { id: { in: unique } },
      select: { id: true, fullName: true },
    });
    return new Map(rows.map((row) => [row.id, row]));
  }
}

const lineData = (line: SavePurchaseOrderInput['lines'][number]) => ({
  variantId: line.variantId,
  quantity: line.quantity,
  unitPrice: new Prisma.Decimal(line.unitPrice),
});
