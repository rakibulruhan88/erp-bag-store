import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type AuthUser,
  type CreateProductionReceiptInput,
  hasGlobalPermission,
  hasPermission,
  PERMISSIONS,
  type ProductionReceipt,
  type ProductionReceiptPage,
  type ProductionReceiptQuery,
  type ProductionReceiptSummary,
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
import { assertAt, assertStockLocation, visibleLocations } from '../inventory/stock-scope.js';
import { SettingsService } from '../settings/settings.service.js';

const OPTION = { select: { name: true } } as const;
const REFERENCE = 'production_receipt';

const SUMMARY_SELECT = {
  id: true,
  number: true,
  status: true,
  createdAt: true,
  createdById: true,
  location: { select: { id: true, code: true, name: true } },
  lines: { select: { quantity: true } },
} satisfies Prisma.ProductionReceiptSelect;
type SummaryRow = Prisma.ProductionReceiptGetPayload<{ select: typeof SUMMARY_SELECT }>;

const notFound = () =>
  rejection(HttpStatus.NOT_FOUND, 'PRODUCTION_NOT_FOUND', 'No such production receipt');

/**
 * Finished bags from the factory put into stock. With a cost to make, they
 * move the average cost like a purchase; without one, they add stock only.
 * A mistake is voided by someone else, as with a stock adjustment.
 */
@Injectable()
export class ProductionReceiptsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly counters: CountersService,
    private readonly inventory: InventoryService,
    private readonly settings: SettingsService,
  ) {}

  async list(actor: AuthUser, query: ProductionReceiptQuery): Promise<ProductionReceiptPage> {
    const where: Prisma.ProductionReceiptWhereInput = { locationId: visibleLocations(actor) ?? {} };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.productionReceipt.findMany({
        where,
        select: SUMMARY_SELECT,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...toOffset(query),
      }),
      this.prisma.productionReceipt.count({ where }),
    ]);
    const people = await this.people(rows.map((row) => row.createdById));
    return toPage(
      rows.map((row) => this.summary(row, people)),
      total,
      query,
    );
  }

  async get(actor: AuthUser, id: string): Promise<ProductionReceipt> {
    const row = await this.prisma.productionReceipt.findUnique({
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
    if (!row || !hasPermission(actor, PERMISSIONS.STOCK_VIEW, row.locationId)) {
      throw notFound();
    }
    const selfOk = await this.settings.maySelfApprove(actor);
    const people = await this.people([row.createdById, row.voidedById ?? []].flat());
    const seesCost = hasGlobalPermission(actor, PERMISSIONS.COST_VIEW);
    return {
      ...this.summary(row, people),
      note: row.note,
      lines: row.lines.map((line) => ({
        variantId: line.variantId,
        productName: line.variant.product.name,
        variantLabel: variantLabel(line.variant),
        sku: line.variant.sku,
        quantity: line.quantity,
        ...(seesCost ? { unitCost: line.unitCost?.toFixed(4) ?? null } : {}),
      })),
      voidedAt: row.voidedAt?.toISOString() ?? null,
      voidedBy: (row.voidedById && people.get(row.voidedById)) || null,
      voidReason: row.voidReason,
      can: {
        void:
          row.status === 'POSTED' &&
          (row.createdById !== actor.id || selfOk) &&
          hasPermission(actor, PERMISSIONS.STOCK_APPROVE, row.locationId),
      },
    };
  }

  async create(actor: AuthUser, input: CreateProductionReceiptInput): Promise<ProductionReceipt> {
    assertAt(actor, PERMISSIONS.PRODUCTION_RECEIVE, input.locationId);
    await assertStockLocation(this.prisma, input.locationId);
    if (
      input.lines.some((line) => line.unitCost !== null) &&
      !hasGlobalPermission(actor, PERMISSIONS.COST_VIEW)
    ) {
      throw rejection(HttpStatus.FORBIDDEN, 'PERMISSION_DENIED', 'Setting costs is not allowed');
    }
    const found = await this.prisma.productVariant.count({
      where: { id: { in: input.lines.map((line) => line.variantId) } },
    });
    if (found !== input.lines.length) {
      throw rejection(HttpStatus.BAD_REQUEST, 'VARIANT_NOT_FOUND', 'A chosen item does not exist');
    }

    const id = await this.prisma.$transaction(
      async (tx) => {
        const number = `PRD-${String(await this.counters.next('production_receipt', tx)).padStart(5, '0')}`;
        const created = await tx.productionReceipt.create({
          data: {
            number,
            locationId: input.locationId,
            note: input.note,
            createdById: actor.id,
            lines: {
              create: input.lines.map((line) => ({
                variantId: line.variantId,
                quantity: line.quantity,
                unitCost: line.unitCost === null ? null : new Prisma.Decimal(line.unitCost),
              })),
            },
          },
          select: { id: true },
        });
        await this.inventory.post(tx, {
          kind: 'PRODUCTION',
          lines: input.lines.map((line) => ({
            locationId: input.locationId,
            variantId: line.variantId,
            quantity: line.quantity,
            unitCost: line.unitCost === null ? null : new Prisma.Decimal(line.unitCost),
          })),
          reference: { type: REFERENCE, id: created.id },
          actorId: actor.id,
        });
        await this.audit.record(
          {
            action: 'production.receive',
            actorUserId: actor.id,
            entityType: REFERENCE,
            entityId: created.id,
            locationId: input.locationId,
            after: {
              number,
              lines: input.lines.length,
              units: input.lines.reduce((sum, line) => sum + line.quantity, 0),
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

  async void(actor: AuthUser, id: string, input: VoidInput): Promise<ProductionReceipt> {
    let selfApproved = false;
    await this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<
        Array<{ status: string; location_id: string; created_by_id: string }>
      >`
        SELECT status::text, location_id::text, created_by_id::text FROM production_receipts
        WHERE id = ${id}::uuid FOR UPDATE`;
      const locked = rows[0];
      if (!locked || !hasPermission(actor, PERMISSIONS.STOCK_VIEW, locked.location_id)) {
        throw notFound();
      }
      assertAt(actor, PERMISSIONS.STOCK_APPROVE, locked.location_id);
      selfApproved = locked.created_by_id === actor.id;
      if (selfApproved && !(await this.settings.maySelfApprove(actor))) {
        throw rejection(
          HttpStatus.FORBIDDEN,
          'CANNOT_DECIDE_OWN',
          'Someone other than whoever entered it must void it',
        );
      }
      if (locked.status !== 'POSTED') {
        throw rejection(HttpStatus.CONFLICT, 'ALREADY_VOIDED', 'This receipt was already voided');
      }
      const row = await tx.productionReceipt.update({
        where: { id },
        data: {
          status: 'VOIDED',
          voidedById: actor.id,
          voidedAt: new Date(),
          voidReason: input.reason,
        },
        select: {
          number: true,
          locationId: true,
          lines: { select: { variantId: true, quantity: true } },
        },
      });
      await this.inventory.post(tx, {
        kind: 'PRODUCTION_VOID',
        lines: row.lines.map((line) => ({
          locationId: row.locationId,
          variantId: line.variantId,
          quantity: -line.quantity,
        })),
        reference: { type: REFERENCE, id },
        actorId: actor.id,
      });
      await this.audit.record(
        {
          action: 'production.receive_void',
          actorUserId: actor.id,
          entityType: REFERENCE,
          entityId: id,
          locationId: row.locationId,
          after: { number: row.number, reason: input.reason, selfApproved },
        },
        tx,
      );
    });
    return this.get(actor, id);
  }

  private summary(
    row: SummaryRow,
    people: Map<string, { id: string; fullName: string }>,
  ): ProductionReceiptSummary {
    return {
      id: row.id,
      number: row.number,
      location: row.location,
      status: row.status,
      lineCount: row.lines.length,
      units: row.lines.reduce((sum, line) => sum + line.quantity, 0),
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
