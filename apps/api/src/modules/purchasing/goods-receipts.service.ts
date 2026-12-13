import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type AuthUser,
  compareMoney,
  type GoodsReceipt,
  type GoodsReceiptPage,
  type GoodsReceiptQuery,
  type GoodsReceiptSummary,
  hasGlobalPermission,
  hasPermission,
  isZeroMoney,
  PERMISSIONS,
  type ReceiveGoodsInput,
  toOffset,
  toPage,
  variantLabel,
  type VoidInput,
} from '@bag-erp/shared';
import { rejection } from '../../common/errors/reject.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { CountersService } from '../catalog/counters.service.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { assertAt, assertStockLocation } from '../inventory/stock-scope.js';
import { landedUnitCosts } from './landed-cost.js';
import { dateOf, dayOf, dueAtOf, money, purchaseLocations } from './purchasing-scope.js';
import { assertNotFuture, SupplierPaymentsService } from './supplier-payments.service.js';
import { SupplierLedger } from './supplier-ledger.js';

const OPTION = { select: { name: true } } as const;
const REFERENCE = 'goods_receipt';
const Decimal = Prisma.Decimal;

const SUMMARY_SELECT = {
  id: true,
  number: true,
  supplierBillNo: true,
  billDate: true,
  dueDate: true,
  status: true,
  total: true,
  receivedAt: true,
  receivedById: true,
  supplier: { select: { id: true, code: true, name: true } },
  location: { select: { id: true, code: true, name: true } },
  order: { select: { id: true, number: true } },
  lines: { select: { quantity: true } },
} satisfies Prisma.GoodsReceiptSelect;
type SummaryRow = Prisma.GoodsReceiptGetPayload<{ select: typeof SUMMARY_SELECT }>;

const notFound = () =>
  rejection(HttpStatus.NOT_FOUND, 'RECEIPT_NOT_FOUND', 'No such goods receipt');

/**
 * Goods that arrived from a supplier, and their bill. Receiving puts the
 * stock in at what each unit really cost (discount and transport shared out)
 * and adds the bill to what is owed, in one transaction. A void takes both
 * back, but only while the stock is still there and nothing was paid on it.
 */
@Injectable()
export class GoodsReceiptsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly counters: CountersService,
    private readonly inventory: InventoryService,
    private readonly ledger: SupplierLedger,
    private readonly payments: SupplierPaymentsService,
  ) {}

  async list(actor: AuthUser, query: GoodsReceiptQuery): Promise<GoodsReceiptPage> {
    const where: Prisma.GoodsReceiptWhereInput = {
      AND: [
        { locationId: purchaseLocations(actor) ?? {} },
        query.supplierId ? { supplierId: query.supplierId } : {},
        query.status ? { status: query.status } : {},
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.goodsReceipt.findMany({
        where,
        select: SUMMARY_SELECT,
        orderBy: [{ receivedAt: 'desc' }, { id: 'desc' }],
        ...toOffset(query),
      }),
      this.prisma.goodsReceipt.count({ where }),
    ]);
    const people = await this.people(rows.map((row) => row.receivedById));
    const seesCost = hasGlobalPermission(actor, PERMISSIONS.COST_VIEW);
    return toPage(
      rows.map((row) => this.summary(row, people, seesCost)),
      total,
      query,
    );
  }

  async get(actor: AuthUser, id: string): Promise<GoodsReceipt> {
    const row = await this.prisma.goodsReceipt.findUnique({
      where: { id },
      select: {
        ...SUMMARY_SELECT,
        locationId: true,
        note: true,
        subtotal: true,
        discount: true,
        transportCost: true,
        voidedAt: true,
        voidedById: true,
        voidReason: true,
        payments: {
          select: { id: true, number: true, amount: true, status: true },
          orderBy: { createdAt: 'asc' },
        },
        lines: {
          select: {
            variantId: true,
            quantity: true,
            unitPrice: true,
            landedUnitCost: true,
            variant: {
              select: {
                sku: true,
                barcode: true,
                retailPrice: true,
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
    const people = await this.people([row.receivedById, row.voidedById ?? []].flat());
    const seesCost = hasGlobalPermission(actor, PERMISSIONS.COST_VIEW);
    const returned = new Map(
      (
        await this.prisma.purchaseReturnLine.groupBy({
          by: ['variantId'],
          where: { return: { receiptId: id, status: 'POSTED' } },
          _sum: { quantity: true },
        })
      ).map((line) => [line.variantId, line._sum.quantity ?? 0]),
    );
    const paid = row.payments
      .filter((payment) => payment.status === 'POSTED')
      .reduce((sum, payment) => sum.add(payment.amount), new Decimal(0));
    return {
      ...this.summary(row, people, seesCost),
      note: row.note,
      money: seesCost
        ? {
            subtotal: money(row.subtotal),
            discount: money(row.discount),
            transportCost: money(row.transportCost),
            total: money(row.total),
            paid: money(paid),
          }
        : null,
      lines: row.lines.map((line) => ({
        variantId: line.variantId,
        productName: line.variant.product.name,
        variantLabel: variantLabel(line.variant),
        sku: line.variant.sku,
        quantity: line.quantity,
        returned: returned.get(line.variantId) ?? 0,
        barcode: line.variant.barcode,
        retailPrice: money(line.variant.retailPrice),
        ...(seesCost
          ? { unitPrice: money(line.unitPrice), landedUnitCost: line.landedUnitCost.toFixed(4) }
          : {}),
      })),
      payments: seesCost
        ? row.payments.map((payment) => ({ ...payment, amount: money(payment.amount) }))
        : [],
      voidedAt: row.voidedAt?.toISOString() ?? null,
      voidedBy: (row.voidedById && people.get(row.voidedById)) || null,
      voidReason: row.voidReason,
      can: {
        void:
          row.status === 'POSTED' &&
          hasPermission(actor, PERMISSIONS.PURCHASE_VOID, row.locationId),
        return:
          row.status === 'POSTED' &&
          hasPermission(actor, PERMISSIONS.PURCHASE_RECEIVE, row.locationId),
      },
    };
  }

  async receive(actor: AuthUser, input: ReceiveGoodsInput): Promise<GoodsReceipt> {
    assertAt(actor, PERMISSIONS.PURCHASE_RECEIVE, input.locationId);
    await assertStockLocation(this.prisma, input.locationId);
    assertNotFuture(input.billDate);
    const seesCost = hasGlobalPermission(actor, PERMISSIONS.COST_VIEW);
    // Prices, discounts and transport are cost information: only those who
    // see costs set them. Others receive against an order, counting only.
    if (
      !seesCost &&
      (!input.orderId || !isZeroMoney(input.discount) || !isZeroMoney(input.transportCost))
    ) {
      throw rejection(HttpStatus.FORBIDDEN, 'PERMISSION_DENIED', 'Setting prices is not allowed');
    }
    if (input.payNow && !hasGlobalPermission(actor, PERMISSIONS.SUPPLIER_PAY)) {
      throw rejection(HttpStatus.FORBIDDEN, 'PERMISSION_DENIED', 'Paying suppliers is not allowed');
    }
    const supplier = await this.prisma.supplier.findUnique({
      where: { id: input.supplierId },
      select: { isActive: true, paymentTermDays: true },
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

    const id = await this.prisma.$transaction(
      async (tx) => {
        const priced = input.orderId
          ? await this.againstOrder(tx, input)
          : input.lines.map((line) => {
              if (line.unitPrice === null) {
                throw rejection(
                  HttpStatus.BAD_REQUEST,
                  'PRICE_REQUIRED',
                  'Every item needs a price',
                );
              }
              return { ...line, unitPrice: new Decimal(line.unitPrice), orderLineId: null };
            });

        const discount = new Decimal(input.discount);
        const transport = new Decimal(input.transportCost);
        const subtotal = priced.reduce(
          (sum, line) => sum.add(line.unitPrice.mul(line.quantity)),
          new Decimal(0),
        );
        if (discount.greaterThan(subtotal)) {
          throw rejection(
            HttpStatus.BAD_REQUEST,
            'DISCOUNT_TOO_LARGE',
            'The discount is more than the goods are worth',
          );
        }
        const total = subtotal.sub(discount).add(transport);
        if (input.payNow && compareMoney(input.payNow.amount, money(total)) > 0) {
          throw rejection(
            HttpStatus.BAD_REQUEST,
            'PAYMENT_TOO_LARGE',
            'More cannot be paid now than the bill comes to',
          );
        }
        const costs = landedUnitCosts(priced, discount, transport);
        const billDate = dateOf(input.billDate);
        const dueDate = new Date(
          billDate.getTime() + supplier.paymentTermDays * 24 * 60 * 60 * 1000,
        );

        const number = `GRN-${String(await this.counters.next('goods_receipt', tx)).padStart(5, '0')}`;
        const created = await tx.goodsReceipt.create({
          data: {
            number,
            supplierId: input.supplierId,
            locationId: input.locationId,
            orderId: input.orderId,
            supplierBillNo: input.supplierBillNo,
            billDate,
            dueDate,
            subtotal,
            discount,
            transportCost: transport,
            total,
            note: input.note,
            receivedById: actor.id,
            lines: {
              create: priced.map((line, index) => ({
                variantId: line.variantId,
                orderLineId: line.orderLineId,
                quantity: line.quantity,
                unitPrice: line.unitPrice,
                landedUnitCost: costs[index] ?? line.unitPrice,
              })),
            },
          },
          select: { id: true },
        });

        await this.inventory.post(tx, {
          kind: 'PURCHASE',
          lines: priced.map((line, index) => ({
            locationId: input.locationId,
            variantId: line.variantId,
            quantity: line.quantity,
            unitCost: costs[index] ?? line.unitPrice,
          })),
          reference: { type: REFERENCE, id: created.id },
          actorId: actor.id,
        });
        await this.ledger.post(tx, {
          supplierId: input.supplierId,
          kind: 'BILL',
          amount: total,
          dueAt: dueAtOf(dueDate),
          receiptId: created.id,
          actorId: actor.id,
        });
        if (input.payNow) {
          await this.payments.record(tx, actor, {
            supplierId: input.supplierId,
            amount: input.payNow.amount,
            method: input.payNow.method,
            reference: input.payNow.reference,
            paidOn: input.billDate,
            note: `Paid on receipt ${number}`,
            receiptId: created.id,
          });
        }
        await this.audit.record(
          {
            action: 'purchase.receive',
            actorUserId: actor.id,
            entityType: REFERENCE,
            entityId: created.id,
            locationId: input.locationId,
            after: {
              number,
              orderId: input.orderId,
              lines: priced.length,
              units: priced.reduce((sum, line) => sum + line.quantity, 0),
              total: money(total),
            },
          },
          tx,
        );
        return created.id;
      },
      { timeout: 60_000 },
    );
    return this.get(actor, id);
  }

  /** Takes the goods and the bill back. Payments made on it must be voided first. */
  async void(actor: AuthUser, id: string, input: VoidInput): Promise<GoodsReceipt> {
    await this.prisma.$transaction(
      async (tx) => {
        const rows = await tx.$queryRaw<Array<{ status: string; location_id: string }>>`
          SELECT status::text, location_id::text FROM goods_receipts WHERE id = ${id}::uuid FOR UPDATE`;
        const locked = rows[0];
        if (!locked || !hasPermission(actor, PERMISSIONS.PURCHASE_VIEW, locked.location_id)) {
          throw notFound();
        }
        assertAt(actor, PERMISSIONS.PURCHASE_VOID, locked.location_id);
        if (locked.status !== 'POSTED') {
          throw rejection(HttpStatus.CONFLICT, 'ALREADY_VOIDED', 'This receipt was already voided');
        }
        const paid = await tx.supplierPayment.count({ where: { receiptId: id, status: 'POSTED' } });
        if (paid > 0) {
          throw rejection(
            HttpStatus.CONFLICT,
            'RECEIPT_HAS_PAYMENTS',
            'Void the payments made on this receipt first',
          );
        }
        const returned = await tx.purchaseReturn.count({
          where: { receiptId: id, status: 'POSTED' },
        });
        if (returned > 0) {
          throw rejection(
            HttpStatus.CONFLICT,
            'RECEIPT_HAS_RETURNS',
            'Void the returns made against this receipt first',
          );
        }
        const receipt = await tx.goodsReceipt.findUniqueOrThrow({
          where: { id },
          select: {
            number: true,
            supplierId: true,
            locationId: true,
            orderId: true,
            total: true,
            dueDate: true,
            lines: { select: { variantId: true, quantity: true, orderLineId: true } },
          },
        });

        // Out again at the current average: the stock must still be here.
        await this.inventory.post(tx, {
          kind: 'RECEIPT_VOID',
          lines: receipt.lines.map((line) => ({
            locationId: receipt.locationId,
            variantId: line.variantId,
            quantity: -line.quantity,
          })),
          reference: { type: REFERENCE, id },
          actorId: actor.id,
        });
        await this.ledger.post(tx, {
          supplierId: receipt.supplierId,
          kind: 'BILL_VOID',
          amount: receipt.total.neg(),
          // Carries its bill's due date, so the two cancel out in what is overdue.
          dueAt: dueAtOf(receipt.dueDate),
          receiptId: id,
          note: input.reason,
          actorId: actor.id,
        });
        if (receipt.orderId) {
          await this.unreceive(tx, receipt.orderId, receipt.lines);
        }
        await tx.goodsReceipt.update({
          where: { id },
          data: {
            status: 'VOIDED',
            voidedById: actor.id,
            voidedAt: new Date(),
            voidReason: input.reason,
          },
        });
        await this.audit.record(
          {
            action: 'purchase.receive_void',
            actorUserId: actor.id,
            entityType: REFERENCE,
            entityId: id,
            locationId: receipt.locationId,
            after: { number: receipt.number, reason: input.reason },
          },
          tx,
        );
      },
      { timeout: 60_000 },
    );
    return this.get(actor, id);
  }

  /** Checks a receipt against its order, takes the order's prices, and counts it received. */
  private async againstOrder(
    tx: Prisma.TransactionClient,
    input: ReceiveGoodsInput,
  ): Promise<
    Array<{ variantId: string; quantity: number; unitPrice: Prisma.Decimal; orderLineId: string }>
  > {
    const orderId = input.orderId ?? '';
    const rows = await tx.$queryRaw<
      Array<{ status: string; supplier_id: string; location_id: string }>
    >`
      SELECT status::text, supplier_id::text, location_id::text FROM purchase_orders
      WHERE id = ${orderId}::uuid FOR UPDATE`;
    const order = rows[0];
    if (!order) {
      throw rejection(HttpStatus.BAD_REQUEST, 'ORDER_NOT_FOUND', 'No such purchase order');
    }
    if (order.status !== 'ORDERED' && order.status !== 'PARTIAL') {
      throw rejection(HttpStatus.CONFLICT, 'ORDER_NOT_OPEN', 'This order is not waiting for goods');
    }
    if (order.supplier_id !== input.supplierId || order.location_id !== input.locationId) {
      throw rejection(
        HttpStatus.BAD_REQUEST,
        'ORDER_MISMATCH',
        'The order is for another supplier or place',
      );
    }
    const lines = await tx.purchaseOrderLine.findMany({
      where: { orderId },
      select: { id: true, variantId: true, quantity: true, received: true, unitPrice: true },
    });
    const byVariant = new Map(lines.map((line) => [line.variantId, line]));
    const priced = input.lines.map((line) => {
      const ordered = byVariant.get(line.variantId);
      if (!ordered) {
        throw rejection(HttpStatus.BAD_REQUEST, 'NOT_ON_ORDER', 'An item is not on the order');
      }
      if (ordered.received + line.quantity > ordered.quantity) {
        throw rejection(
          HttpStatus.CONFLICT,
          'OVER_RECEIVED',
          'More is being received than is still due on the order',
        );
      }
      return {
        variantId: line.variantId,
        quantity: line.quantity,
        unitPrice: ordered.unitPrice,
        orderLineId: ordered.id,
      };
    });
    for (const line of priced) {
      await tx.purchaseOrderLine.update({
        where: { id: line.orderLineId },
        data: { received: { increment: line.quantity } },
      });
    }
    await this.restate(tx, orderId);
    return priced;
  }

  private async unreceive(
    tx: Prisma.TransactionClient,
    orderId: string,
    lines: Array<{ quantity: number; orderLineId: string | null }>,
  ): Promise<void> {
    await tx.$queryRaw`SELECT id FROM purchase_orders WHERE id = ${orderId}::uuid FOR UPDATE`;
    for (const line of lines) {
      if (line.orderLineId) {
        await tx.purchaseOrderLine.update({
          where: { id: line.orderLineId },
          data: { received: { decrement: line.quantity } },
        });
      }
    }
    await this.restate(tx, orderId);
  }

  /** An order's status from what has arrived; a closed order stays closed. */
  private async restate(tx: Prisma.TransactionClient, orderId: string): Promise<void> {
    const order = await tx.purchaseOrder.findUniqueOrThrow({
      where: { id: orderId },
      select: { status: true, lines: { select: { quantity: true, received: true } } },
    });
    if (order.status === 'CLOSED' || order.status === 'CANCELLED') {
      return;
    }
    const all = order.lines.every((line) => line.received >= line.quantity);
    const none = order.lines.every((line) => line.received === 0);
    await tx.purchaseOrder.update({
      where: { id: orderId },
      data: { status: all ? 'RECEIVED' : none ? 'ORDERED' : 'PARTIAL' },
    });
  }

  private summary(
    row: SummaryRow,
    people: Map<string, { id: string; fullName: string }>,
    seesCost: boolean,
  ): GoodsReceiptSummary {
    return {
      id: row.id,
      number: row.number,
      supplier: row.supplier,
      location: row.location,
      order: row.order,
      supplierBillNo: row.supplierBillNo,
      billDate: dayOf(row.billDate),
      dueDate: dayOf(row.dueDate),
      status: row.status,
      lineCount: row.lines.length,
      units: row.lines.reduce((sum, line) => sum + line.quantity, 0),
      ...(seesCost ? { total: money(row.total) } : {}),
      receivedAt: row.receivedAt.toISOString(),
      receivedBy: people.get(row.receivedById) ?? null,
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
