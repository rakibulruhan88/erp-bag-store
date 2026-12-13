import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type AuthUser,
  type CreatePurchaseReturnInput,
  hasGlobalPermission,
  hasPermission,
  PERMISSIONS,
  type PurchaseReturn,
  type PurchaseReturnPage,
  type PurchaseReturnQuery,
  type PurchaseReturnSummary,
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
import { money, purchaseLocations } from './purchasing-scope.js';
import { SupplierLedger } from './supplier-ledger.js';

const OPTION = { select: { name: true } } as const;
const REFERENCE = 'purchase_return';
const Decimal = Prisma.Decimal;

const SUMMARY_SELECT = {
  id: true,
  number: true,
  status: true,
  total: true,
  createdAt: true,
  createdById: true,
  supplier: { select: { id: true, code: true, name: true } },
  location: { select: { id: true, code: true, name: true } },
  receipt: { select: { id: true, number: true } },
  lines: { select: { quantity: true } },
} satisfies Prisma.PurchaseReturnSelect;
type SummaryRow = Prisma.PurchaseReturnGetPayload<{ select: typeof SUMMARY_SELECT }>;

const notFound = () => rejection(HttpStatus.NOT_FOUND, 'RETURN_NOT_FOUND', 'No such return');

/**
 * Goods sent back to a supplier: they leave stock and lower what is owed.
 * Each is credited at what it cost, so no one types a price: against a
 * receipt, the cost it arrived at; without one, today's average cost.
 */
@Injectable()
export class PurchaseReturnsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly counters: CountersService,
    private readonly inventory: InventoryService,
    private readonly ledger: SupplierLedger,
  ) {}

  async list(actor: AuthUser, query: PurchaseReturnQuery): Promise<PurchaseReturnPage> {
    const where: Prisma.PurchaseReturnWhereInput = {
      AND: [
        { locationId: purchaseLocations(actor) ?? {} },
        query.supplierId ? { supplierId: query.supplierId } : {},
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.purchaseReturn.findMany({
        where,
        select: SUMMARY_SELECT,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...toOffset(query),
      }),
      this.prisma.purchaseReturn.count({ where }),
    ]);
    const people = await this.people(rows.map((row) => row.createdById));
    const seesCost = hasGlobalPermission(actor, PERMISSIONS.COST_VIEW);
    return toPage(
      rows.map((row) => this.summary(row, people, seesCost)),
      total,
      query,
    );
  }

  async get(actor: AuthUser, id: string): Promise<PurchaseReturn> {
    const row = await this.prisma.purchaseReturn.findUnique({
      where: { id },
      select: {
        ...SUMMARY_SELECT,
        locationId: true,
        note: true,
        voidedAt: true,
        voidedById: true,
        voidReason: true,
        lines: {
          select: {
            variantId: true,
            quantity: true,
            unitCost: true,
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
    const people = await this.people([row.createdById, row.voidedById ?? []].flat());
    const seesCost = hasGlobalPermission(actor, PERMISSIONS.COST_VIEW);
    return {
      ...this.summary(row, people, seesCost),
      note: row.note,
      lines: row.lines.map((line) => ({
        variantId: line.variantId,
        productName: line.variant.product.name,
        variantLabel: variantLabel(line.variant),
        sku: line.variant.sku,
        quantity: line.quantity,
        ...(seesCost ? { unitCost: line.unitCost.toFixed(4) } : {}),
      })),
      voidedAt: row.voidedAt?.toISOString() ?? null,
      voidedBy: (row.voidedById && people.get(row.voidedById)) || null,
      voidReason: row.voidReason,
      can: {
        void:
          row.status === 'POSTED' &&
          hasPermission(actor, PERMISSIONS.PURCHASE_VOID, row.locationId),
      },
    };
  }

  async create(actor: AuthUser, input: CreatePurchaseReturnInput): Promise<PurchaseReturn> {
    assertAt(actor, PERMISSIONS.PURCHASE_RECEIVE, input.locationId);
    await assertStockLocation(this.prisma, input.locationId);
    const supplier = await this.prisma.supplier.findUnique({
      where: { id: input.supplierId },
      select: { id: true },
    });
    if (!supplier) {
      throw rejection(HttpStatus.BAD_REQUEST, 'SUPPLIER_NOT_FOUND', 'No such supplier');
    }

    const id = await this.prisma.$transaction(
      async (tx) => {
        const costs = input.receiptId
          ? await this.fromReceipt(tx, input)
          : await this.atAverage(
              tx,
              input.lines.map((line) => line.variantId),
            );
        const lines = input.lines.map((line) => ({
          ...line,
          unitCost: costs.get(line.variantId) ?? new Decimal(0),
        }));
        const total = lines
          .reduce((sum, line) => sum.add(line.unitCost.mul(line.quantity)), new Decimal(0))
          .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

        const number = `PRT-${String(await this.counters.next('purchase_return', tx)).padStart(5, '0')}`;
        const created = await tx.purchaseReturn.create({
          data: {
            number,
            supplierId: input.supplierId,
            locationId: input.locationId,
            receiptId: input.receiptId,
            total,
            note: input.note,
            createdById: actor.id,
            lines: {
              create: lines.map((line) => ({
                variantId: line.variantId,
                quantity: line.quantity,
                unitCost: line.unitCost,
              })),
            },
          },
          select: { id: true },
        });
        await this.inventory.post(tx, {
          kind: 'PURCHASE_RETURN',
          lines: lines.map((line) => ({
            locationId: input.locationId,
            variantId: line.variantId,
            quantity: -line.quantity,
          })),
          reference: { type: REFERENCE, id: created.id },
          actorId: actor.id,
        });
        await this.ledger.post(tx, {
          supplierId: input.supplierId,
          kind: 'RETURN',
          amount: total.neg(),
          returnId: created.id,
          receiptId: input.receiptId,
          actorId: actor.id,
        });
        await this.audit.record(
          {
            action: 'purchase.return',
            actorUserId: actor.id,
            entityType: REFERENCE,
            entityId: created.id,
            locationId: input.locationId,
            after: { number, receiptId: input.receiptId, lines: lines.length, total: money(total) },
          },
          tx,
        );
        return created.id;
      },
      { timeout: 60_000 },
    );
    return this.get(actor, id);
  }

  /** The goods come back into stock and the credit is taken off again. */
  async void(actor: AuthUser, id: string, input: VoidInput): Promise<PurchaseReturn> {
    await this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ status: string; location_id: string }>>`
        SELECT status::text, location_id::text FROM purchase_returns WHERE id = ${id}::uuid FOR UPDATE`;
      const locked = rows[0];
      if (!locked || !hasPermission(actor, PERMISSIONS.PURCHASE_VIEW, locked.location_id)) {
        throw notFound();
      }
      assertAt(actor, PERMISSIONS.PURCHASE_VOID, locked.location_id);
      if (locked.status !== 'POSTED') {
        throw rejection(HttpStatus.CONFLICT, 'ALREADY_VOIDED', 'This return was already voided');
      }
      const row = await tx.purchaseReturn.update({
        where: { id },
        data: {
          status: 'VOIDED',
          voidedById: actor.id,
          voidedAt: new Date(),
          voidReason: input.reason,
        },
        select: {
          number: true,
          supplierId: true,
          locationId: true,
          receiptId: true,
          total: true,
          lines: { select: { variantId: true, quantity: true } },
        },
      });
      await this.inventory.post(tx, {
        kind: 'RETURN_VOID',
        lines: row.lines.map((line) => ({
          locationId: row.locationId,
          variantId: line.variantId,
          quantity: line.quantity,
        })),
        reference: { type: REFERENCE, id },
        actorId: actor.id,
      });
      await this.ledger.post(tx, {
        supplierId: row.supplierId,
        kind: 'RETURN_VOID',
        amount: row.total,
        returnId: id,
        receiptId: row.receiptId,
        note: input.reason,
        actorId: actor.id,
      });
      await this.audit.record(
        {
          action: 'purchase.return_void',
          actorUserId: actor.id,
          entityType: REFERENCE,
          entityId: id,
          locationId: row.locationId,
          after: { number: row.number, reason: input.reason },
        },
        tx,
      );
    });
    return this.get(actor, id);
  }

  /**
   * Costs from the receipt the goods came on. No more of an item can go back
   * than arrived on it, less what earlier returns against it took.
   */
  private async fromReceipt(
    tx: Prisma.TransactionClient,
    input: CreatePurchaseReturnInput,
  ): Promise<Map<string, Prisma.Decimal>> {
    const receiptId = input.receiptId ?? '';
    // Locked, so two returns against one receipt are counted one after the other.
    const rows = await tx.$queryRaw<
      Array<{ status: string; supplier_id: string; location_id: string }>
    >`
      SELECT status::text, supplier_id::text, location_id::text FROM goods_receipts
      WHERE id = ${receiptId}::uuid FOR UPDATE`;
    const receipt = rows[0];
    if (!receipt || receipt.status !== 'POSTED') {
      throw rejection(HttpStatus.BAD_REQUEST, 'RECEIPT_NOT_FOUND', 'No such posted receipt');
    }
    if (receipt.supplier_id !== input.supplierId || receipt.location_id !== input.locationId) {
      throw rejection(
        HttpStatus.BAD_REQUEST,
        'RECEIPT_MISMATCH',
        'The receipt is from another supplier or place',
      );
    }
    const [arrived, returned] = await Promise.all([
      tx.goodsReceiptLine.findMany({
        where: { receiptId },
        select: { variantId: true, quantity: true, landedUnitCost: true },
      }),
      tx.purchaseReturnLine.groupBy({
        by: ['variantId'],
        where: { return: { receiptId, status: 'POSTED' } },
        _sum: { quantity: true },
      }),
    ]);
    const byVariant = new Map(arrived.map((line) => [line.variantId, line]));
    const already = new Map(returned.map((line) => [line.variantId, line._sum.quantity ?? 0]));
    const costs = new Map<string, Prisma.Decimal>();
    for (const line of input.lines) {
      const came = byVariant.get(line.variantId);
      if (!came) {
        throw rejection(
          HttpStatus.BAD_REQUEST,
          'NOT_ON_RECEIPT',
          'An item did not arrive on this receipt',
        );
      }
      if ((already.get(line.variantId) ?? 0) + line.quantity > came.quantity) {
        throw rejection(
          HttpStatus.CONFLICT,
          'OVER_RETURNED',
          'More is being returned than arrived on the receipt',
        );
      }
      costs.set(line.variantId, came.landedUnitCost);
    }
    return costs;
  }

  /** Today's average cost of each item; an item never costed cannot be returned this way. */
  private async atAverage(
    tx: Prisma.TransactionClient,
    variantIds: string[],
  ): Promise<Map<string, Prisma.Decimal>> {
    const variants = await tx.productVariant.findMany({
      where: { id: { in: variantIds } },
      select: { id: true, avgCost: true },
    });
    if (variants.length !== variantIds.length) {
      throw rejection(HttpStatus.BAD_REQUEST, 'VARIANT_NOT_FOUND', 'A chosen item does not exist');
    }
    if (variants.some((variant) => variant.avgCost === null)) {
      throw rejection(
        HttpStatus.BAD_REQUEST,
        'NO_COST',
        'An item has no cost yet; return it against the receipt it came on',
      );
    }
    return new Map(variants.map((variant) => [variant.id, variant.avgCost ?? new Decimal(0)]));
  }

  private summary(
    row: SummaryRow,
    people: Map<string, { id: string; fullName: string }>,
    seesCost: boolean,
  ): PurchaseReturnSummary {
    return {
      id: row.id,
      number: row.number,
      supplier: row.supplier,
      location: row.location,
      receipt: row.receipt,
      status: row.status,
      lineCount: row.lines.length,
      units: row.lines.reduce((sum, line) => sum + line.quantity, 0),
      ...(seesCost ? { total: money(row.total) } : {}),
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
