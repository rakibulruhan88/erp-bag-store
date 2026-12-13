import { randomUUID } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import {
  hasPermission,
  MAX_COUNT_LINES,
  PERMISSIONS,
  toOffset,
  toPage,
  variantLabel,
  type AuthUser,
  type ScanStockCountInput,
  type SetCountedInput,
  type StartStockCountInput,
  type StockCount,
  type StockCountLine,
  type StockCountPage,
  type StockCountQuery,
  type StockCountSummary,
  type SubmitStockCountInput,
} from '@bag-erp/shared';
import { rejection } from '../../common/errors/reject.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { CountersService } from '../catalog/counters.service.js';
import { AdjustmentsService } from './adjustments.service.js';
import { assertAt, assertStockLocation, visibleLocations } from './stock-scope.js';

const OPTION = { select: { name: true } } as const;
const VARIANT = {
  select: {
    sku: true,
    barcode: true,
    color: OPTION,
    size: OPTION,
    material: OPTION,
    product: { select: { name: true } },
  },
} as const;

const SUMMARY_SELECT = {
  id: true,
  number: true,
  status: true,
  note: true,
  startedById: true,
  startedAt: true,
  submittedById: true,
  submittedAt: true,
  location: { select: { id: true, code: true, name: true } },
  adjustment: { select: { id: true, number: true, status: true } },
  _count: { select: { items: true } },
} satisfies Prisma.StockCountSelect;

type SummaryRow = Prisma.StockCountGetPayload<{ select: typeof SUMMARY_SELECT }>;
type VariantRow = Prisma.ProductVariantGetPayload<typeof VARIANT>;
type People = Map<string, { id: string; fullName: string }>;

const notFound = () => rejection(HttpStatus.NOT_FOUND, 'COUNT_NOT_FOUND', 'No such stock count');

/**
 * Physical counts. People scan what is on the shelves; submitting compares
 * that with what the system holds and turns the differences into one
 * adjustment request, approved by someone else like any other. A count moves
 * no stock itself.
 */
@Injectable()
export class StockCountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly counters: CountersService,
    private readonly adjustments: AdjustmentsService,
  ) {}

  async list(actor: AuthUser, query: StockCountQuery): Promise<StockCountPage> {
    const where: Prisma.StockCountWhereInput = {
      AND: [
        { locationId: visibleLocations(actor) ?? {} },
        query.locationId ? { locationId: query.locationId } : {},
        query.status ? { status: query.status } : {},
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.stockCount.findMany({
        where,
        select: SUMMARY_SELECT,
        orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
        ...toOffset(query),
      }),
      this.prisma.stockCount.count({ where }),
    ]);
    const [people, units] = await Promise.all([
      this.people(rows.flatMap((row) => [row.startedById, row.submittedById ?? []].flat())),
      this.unitsCounted(rows.map((row) => row.id)),
    ]);
    return toPage(
      rows.map((row) => this.summary(row, people, units.get(row.id) ?? 0)),
      total,
      query,
    );
  }

  async get(actor: AuthUser, id: string): Promise<StockCount> {
    const row = await this.prisma.stockCount.findUnique({
      where: { id },
      select: {
        ...SUMMARY_SELECT,
        locationId: true,
        items: {
          select: { variantId: true, countedQty: true, expectedQty: true, variant: VARIANT },
          orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        },
      },
    });
    if (!row || !hasPermission(actor, PERMISSIONS.STOCK_VIEW, row.locationId)) {
      throw notFound();
    }
    const open = row.status === 'OPEN';
    const live = open
      ? await this.levels(
          row.locationId,
          row.items.map((item) => item.variantId),
        )
      : new Map<string, number>();
    const people = await this.people([row.startedById, row.submittedById ?? []].flat());
    const units = row.items.reduce((sum, item) => sum + item.countedQty, 0);

    return {
      ...this.summary(row, people, units),
      items: row.items.map((item) =>
        lineOf(
          item.variantId,
          item.variant,
          item.countedQty,
          open ? (live.get(item.variantId) ?? 0) : (item.expectedQty ?? 0),
        ),
      ),
      uncounted: open ? await this.uncounted(id, row.locationId) : null,
      canEdit: open && hasPermission(actor, PERMISSIONS.STOCK_ADJUST, row.locationId),
    };
  }

  async start(actor: AuthUser, input: StartStockCountInput): Promise<StockCount> {
    assertAt(actor, PERMISSIONS.STOCK_ADJUST, input.locationId);
    await assertStockLocation(this.prisma, input.locationId);
    try {
      const id = await this.prisma.$transaction(async (tx) => {
        const number = `CNT-${String(await this.counters.next('stock_count', tx)).padStart(5, '0')}`;
        const created = await tx.stockCount.create({
          data: {
            number,
            locationId: input.locationId,
            note: input.note,
            startedById: actor.id,
          },
          select: { id: true },
        });
        await this.audit.record(
          {
            action: 'stock.count_start',
            actorUserId: actor.id,
            entityType: 'stock_count',
            entityId: created.id,
            locationId: input.locationId,
            after: { number },
          },
          tx,
        );
        return created.id;
      });
      return this.get(actor, id);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const existing = await this.prisma.stockCount.findFirst({
          where: { locationId: input.locationId, status: 'OPEN' },
          select: { id: true },
        });
        // The open count's id, so the screen can lead there.
        throw rejection(
          HttpStatus.CONFLICT,
          'COUNT_ALREADY_OPEN',
          'A count is already open at this location',
          existing ? [existing.id] : undefined,
        );
      }
      throw error;
    }
  }

  /** Adds to what was counted of one item. Safe when several people scan at once. */
  async scan(actor: AuthUser, id: string, input: ScanStockCountInput): Promise<StockCountLine> {
    return this.changeLine(actor, id, input.variantId, async (tx) => {
      await tx.$executeRaw`
        INSERT INTO stock_count_items (id, count_id, variant_id, counted_qty, updated_at)
        VALUES (${randomUUID()}::uuid, ${id}::uuid, ${input.variantId}::uuid, ${input.add}, now())
        ON CONFLICT (count_id, variant_id)
        DO UPDATE SET counted_qty = stock_count_items.counted_qty + EXCLUDED.counted_qty,
                      updated_at = now()`;
    });
  }

  /** Sets what was counted of one item, correcting a mistake. */
  async setCounted(
    actor: AuthUser,
    id: string,
    variantId: string,
    input: SetCountedInput,
  ): Promise<StockCountLine> {
    return this.changeLine(actor, id, variantId, async (tx) => {
      await tx.stockCountItem.upsert({
        where: { countId_variantId: { countId: id, variantId } },
        create: { countId: id, variantId, countedQty: input.countedQty },
        update: { countedQty: input.countedQty },
      });
    });
  }

  /** Sets what was counted of many items at once, as from a filled count sheet. */
  async setManyCounted(
    actor: AuthUser,
    id: string,
    lines: Array<{ variantId: string; countedQty: number }>,
  ): Promise<void> {
    await this.prisma.$transaction(
      async (tx) => {
        const count = await this.lockOpen(tx, actor, id, 'share');
        await tx.$executeRaw`
          INSERT INTO stock_count_items (id, count_id, variant_id, counted_qty, updated_at)
          SELECT gen_random_uuid(), ${id}::uuid, line.variant_id, line.counted_qty, now()
          FROM unnest(${lines.map((line) => line.variantId)}::uuid[],
                      ${lines.map((line) => line.countedQty)}::int[]) AS line(variant_id, counted_qty)
          ON CONFLICT (count_id, variant_id)
          DO UPDATE SET counted_qty = EXCLUDED.counted_qty, updated_at = now()`;
        await this.audit.record(
          {
            action: 'stock.count_sheet',
            actorUserId: actor.id,
            entityType: 'stock_count',
            entityId: id,
            locationId: count.locationId,
            after: { number: count.number, lines: lines.length },
          },
          tx,
        );
      },
      { timeout: 60_000 },
    );
  }

  async removeLine(actor: AuthUser, id: string, variantId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await this.lockOpen(tx, actor, id, 'share');
      await tx.stockCountItem.deleteMany({ where: { countId: id, variantId } });
    });
  }

  /**
   * Fixes what the system held for every counted item and turns the
   * differences into one adjustment request. No difference, no request.
   */
  async submit(actor: AuthUser, id: string, input: SubmitStockCountInput): Promise<StockCount> {
    await this.prisma.$transaction(
      async (tx) => {
        const count = await this.lockOpen(tx, actor, id, 'update');

        if (input.zeroUncounted) {
          const counted = await tx.stockCountItem.findMany({
            where: { countId: id },
            select: { variantId: true },
          });
          const missing = await tx.stockLevel.findMany({
            where: {
              locationId: count.locationId,
              qtyOnHand: { gt: 0 },
              variantId: { notIn: counted.map((item) => item.variantId) },
            },
            select: { variantId: true },
          });
          await tx.stockCountItem.createMany({
            data: missing.map((level) => ({
              countId: id,
              variantId: level.variantId,
              countedQty: 0,
            })),
          });
        }

        const total = await tx.stockCountItem.count({ where: { countId: id } });
        if (total === 0) {
          throw rejection(HttpStatus.BAD_REQUEST, 'COUNT_EMPTY', 'Nothing has been counted');
        }
        if (total > MAX_COUNT_LINES) {
          throw rejection(
            HttpStatus.BAD_REQUEST,
            'COUNT_TOO_LARGE',
            'This count has too many items',
          );
        }

        await tx.$executeRaw`
          UPDATE stock_count_items AS item
          SET expected_qty = COALESCE(
            (SELECT level.qty_on_hand FROM stock_levels AS level
             WHERE level.location_id = ${count.locationId}::uuid
               AND level.variant_id = item.variant_id), 0)
          WHERE item.count_id = ${id}::uuid`;

        const items = await tx.stockCountItem.findMany({
          where: { countId: id },
          select: { variantId: true, countedQty: true, expectedQty: true },
          orderBy: { id: 'asc' },
        });
        const lines = items
          .map((item) => ({
            variantId: item.variantId,
            quantity: item.countedQty - (item.expectedQty ?? 0),
          }))
          .filter((line) => line.quantity !== 0);

        const adjustment =
          lines.length > 0
            ? await this.adjustments.createRequest(tx, actor, {
                locationId: count.locationId,
                reason: 'COUNT_CORRECTION',
                note: `Stock count ${count.number}`,
                lines,
              })
            : null;

        await tx.stockCount.update({
          where: { id },
          data: {
            status: 'SUBMITTED',
            submittedById: actor.id,
            submittedAt: new Date(),
            adjustmentId: adjustment?.id ?? null,
          },
        });
        await this.audit.record(
          {
            action: 'stock.count_submit',
            actorUserId: actor.id,
            entityType: 'stock_count',
            entityId: id,
            locationId: count.locationId,
            after: {
              number: count.number,
              items: items.length,
              differences: lines.length,
              zeroUncounted: input.zeroUncounted,
              adjustment: adjustment?.number ?? null,
            },
          },
          tx,
        );
      },
      { timeout: 120_000 },
    );
    return this.get(actor, id);
  }

  async cancel(actor: AuthUser, id: string): Promise<StockCount> {
    await this.prisma.$transaction(async (tx) => {
      const count = await this.lockOpen(tx, actor, id, 'update');
      await tx.stockCount.update({ where: { id }, data: { status: 'CANCELLED' } });
      await this.audit.record(
        {
          action: 'stock.count_cancel',
          actorUserId: actor.id,
          entityType: 'stock_count',
          entityId: id,
          locationId: count.locationId,
          after: { number: count.number },
        },
        tx,
      );
    });
    return this.get(actor, id);
  }

  /** Runs `change` on one line of an open count, then returns that line. */
  private async changeLine(
    actor: AuthUser,
    id: string,
    variantId: string,
    change: (tx: Prisma.TransactionClient) => Promise<void>,
  ): Promise<StockCountLine> {
    return this.prisma.$transaction(async (tx) => {
      const count = await this.lockOpen(tx, actor, id, 'share');
      const variant = await tx.productVariant.findUnique({ where: { id: variantId }, ...VARIANT });
      if (!variant) {
        throw rejection(
          HttpStatus.BAD_REQUEST,
          'VARIANT_NOT_FOUND',
          'A chosen item does not exist',
        );
      }
      const isNew = (await tx.stockCountItem.count({ where: { countId: id, variantId } })) === 0;
      if (isNew && (await tx.stockCountItem.count({ where: { countId: id } })) >= MAX_COUNT_LINES) {
        throw rejection(HttpStatus.BAD_REQUEST, 'COUNT_TOO_LARGE', 'This count has too many items');
      }
      await change(tx);
      const item = await tx.stockCountItem.findUniqueOrThrow({
        where: { countId_variantId: { countId: id, variantId } },
        select: { countedQty: true },
      });
      const level = await tx.stockLevel.findUnique({
        where: { locationId_variantId: { locationId: count.locationId, variantId } },
        select: { qtyOnHand: true },
      });
      return lineOf(variantId, variant, item.countedQty, level?.qtyOnHand ?? 0);
    });
  }

  /**
   * Locks an open count the actor may change. Lines take a share lock, so
   * several scanners work at once; submitting and cancelling take an update
   * lock, which waits for them and keeps any more from starting.
   */
  private async lockOpen(
    tx: Prisma.TransactionClient,
    actor: AuthUser,
    id: string,
    mode: 'share' | 'update',
  ): Promise<{ locationId: string; number: string }> {
    const rows =
      mode === 'update'
        ? await tx.$queryRaw<Array<{ location_id: string; number: string; status: string }>>`
            SELECT location_id::text, number, status::text FROM stock_counts
            WHERE id = ${id}::uuid FOR UPDATE`
        : await tx.$queryRaw<Array<{ location_id: string; number: string; status: string }>>`
            SELECT location_id::text, number, status::text FROM stock_counts
            WHERE id = ${id}::uuid FOR SHARE`;
    const row = rows[0];
    if (!row || !hasPermission(actor, PERMISSIONS.STOCK_VIEW, row.location_id)) {
      throw notFound();
    }
    assertAt(actor, PERMISSIONS.STOCK_ADJUST, row.location_id);
    if (row.status !== 'OPEN') {
      throw rejection(HttpStatus.CONFLICT, 'COUNT_CLOSED', 'This count is no longer open');
    }
    return { locationId: row.location_id, number: row.number };
  }

  private async levels(locationId: string, variantIds: string[]): Promise<Map<string, number>> {
    if (variantIds.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.stockLevel.findMany({
      where: { locationId, variantId: { in: variantIds } },
      select: { variantId: true, qtyOnHand: true },
    });
    return new Map(rows.map((row) => [row.variantId, row.qtyOnHand]));
  }

  /** What the location holds that this count has not touched. */
  private async uncounted(
    countId: string,
    locationId: string,
  ): Promise<{ lines: number; units: number }> {
    const rows = await this.prisma.$queryRaw<Array<{ lines: bigint; units: bigint | null }>>`
      SELECT count(*) AS lines, sum(level.qty_on_hand) AS units
      FROM stock_levels AS level
      WHERE level.location_id = ${locationId}::uuid
        AND level.qty_on_hand > 0
        AND NOT EXISTS (
          SELECT 1 FROM stock_count_items AS item
          WHERE item.count_id = ${countId}::uuid AND item.variant_id = level.variant_id)`;
    return { lines: Number(rows[0]?.lines ?? 0), units: Number(rows[0]?.units ?? 0) };
  }

  private async unitsCounted(countIds: string[]): Promise<Map<string, number>> {
    if (countIds.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.stockCountItem.groupBy({
      by: ['countId'],
      where: { countId: { in: countIds } },
      _sum: { countedQty: true },
    });
    return new Map(rows.map((row) => [row.countId, row._sum.countedQty ?? 0]));
  }

  private async people(ids: string[]): Promise<People> {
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

  private summary(row: SummaryRow, people: People, unitsCounted: number): StockCountSummary {
    return {
      id: row.id,
      number: row.number,
      location: row.location,
      status: row.status,
      note: row.note,
      itemCount: row._count.items,
      unitsCounted,
      startedBy: people.get(row.startedById) ?? null,
      startedAt: row.startedAt.toISOString(),
      submittedBy: (row.submittedById && people.get(row.submittedById)) || null,
      submittedAt: row.submittedAt?.toISOString() ?? null,
      adjustment: row.adjustment,
    };
  }
}

function lineOf(
  variantId: string,
  variant: VariantRow,
  countedQty: number,
  expectedQty: number,
): StockCountLine {
  return {
    variantId,
    productName: variant.product.name,
    variantLabel: variantLabel(variant),
    sku: variant.sku,
    barcode: variant.barcode,
    countedQty,
    expectedQty,
    difference: countedQty - expectedQty,
  };
}
