import { HttpStatus, Injectable } from '@nestjs/common';
import type { MovementKind, Reconciliation } from '@bag-erp/shared';
import { rejection } from '../../common/errors/reject.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';

/** One change of stock: `quantity` of a variant arrives at (positive) or leaves (negative) a location. */
export interface StockLine {
  locationId: string;
  variantId: string;
  quantity: number;
  /** For a costed arrival only: what one unit cost. `null` when not known. */
  unitCost?: Prisma.Decimal | null;
}

export interface Posting {
  kind: MovementKind;
  lines: StockLine[];
  /** What caused it, such as `{ type: 'stock_adjustment', id }`. */
  reference?: { type: string; id: string };
  actorId: string | null;
}

/** Arrivals that bring their own cost and so move the average cost. */
const COSTED_ARRIVALS = new Set<MovementKind>(['OPENING', 'PURCHASE', 'PRODUCTION']);
/** Rows per statement, well under PostgreSQL's limit on parameters. */
const CHUNK = 2000;

const pairKey = (locationId: string, variantId: string) => `${locationId}:${variantId}`;

function chunks<T>(items: T[]): T[][] {
  const result: T[][] = [];
  for (let start = 0; start < items.length; start += CHUNK) {
    result.push(items.slice(start, start + CHUNK));
  }
  return result;
}

/**
 * The only way stock changes. Every posting writes the ledger
 * (`stock_movements`) and the levels (`stock_levels`) together, inside the
 * caller's transaction, so the two always agree.
 *
 * Concurrency: the level rows a posting touches are locked in a fixed order
 * (location, then variant), and variant rows after them, also in a fixed
 * order, so two postings never wait on each other in a circle. Stock never
 * goes below zero: the posting is refused here, and the database refuses it
 * again if code ever got past this.
 */
@Injectable()
export class InventoryService {
  constructor(private readonly prisma: PrismaService) {}

  async post(tx: Prisma.TransactionClient, posting: Posting): Promise<void> {
    const lines = [...posting.lines].sort(
      (a, b) => a.locationId.localeCompare(b.locationId) || a.variantId.localeCompare(b.variantId),
    );
    if (lines.length === 0) {
      return;
    }
    const costed = COSTED_ARRIVALS.has(posting.kind);
    const seen = new Set<string>();
    for (const line of lines) {
      const key = pairKey(line.locationId, line.variantId);
      if (!Number.isInteger(line.quantity) || line.quantity === 0) {
        throw new Error(`A stock line needs a whole, non-zero quantity (${key})`);
      }
      if (costed && line.quantity < 0) {
        throw new Error(`A ${posting.kind} posting only adds stock (${key})`);
      }
      if (seen.has(key)) {
        throw new Error(`A posting lists ${key} twice`);
      }
      seen.add(key);
    }

    // Every pair needs a level row to lock; a new pair starts at zero.
    for (const part of chunks(lines)) {
      await tx.stockLevel.createMany({
        data: part.map((line) => ({ locationId: line.locationId, variantId: line.variantId })),
        skipDuplicates: true,
      });
    }

    const onHand = new Map<string, number>();
    for (const part of chunks(lines)) {
      const pairs = Prisma.join(
        part.map((line) => Prisma.sql`(${line.locationId}::uuid, ${line.variantId}::uuid)`),
      );
      const rows = await tx.$queryRaw<
        Array<{ location_id: string; variant_id: string; qty_on_hand: number }>
      >`
        SELECT location_id, variant_id, qty_on_hand
        FROM stock_levels
        WHERE (location_id, variant_id) IN (${pairs})
        ORDER BY location_id, variant_id
        FOR UPDATE`;
      for (const row of rows) {
        onHand.set(pairKey(row.location_id, row.variant_id), row.qty_on_hand);
      }
    }

    const after = new Map<string, number>();
    const short: StockLine[] = [];
    for (const line of lines) {
      const key = pairKey(line.locationId, line.variantId);
      const next = (onHand.get(key) ?? 0) + line.quantity;
      if (next < 0) {
        short.push(line);
      }
      after.set(key, next);
    }
    if (short.length > 0) {
      throw await this.shortage(tx, short, onHand);
    }

    const variantIds = [...new Set(lines.map((line) => line.variantId))].sort();
    const averages = await this.averages(tx, variantIds, costed);
    const unitCostOf = new Map<string, Prisma.Decimal | null>();

    if (costed) {
      // The company-wide quantity each average was built on, before this posting.
      const totals = new Map(
        (
          await tx.$queryRaw<Array<{ variant_id: string; total: bigint }>>`
            SELECT variant_id, SUM(qty_on_hand)::bigint AS total
            FROM stock_levels
            WHERE variant_id IN (${Prisma.join(variantIds.map((variantId) => Prisma.sql`${variantId}::uuid`))})
            GROUP BY variant_id`
        ).map((row) => [row.variant_id, Number(row.total)]),
      );
      const changed = new Set<string>();
      for (const line of lines) {
        const key = pairKey(line.locationId, line.variantId);
        const current = averages.get(line.variantId) ?? null;
        const cost = line.unitCost ?? null;
        unitCostOf.set(key, cost ?? current);
        const held = totals.get(line.variantId) ?? 0;
        if (cost !== null) {
          // Moving average: what was held at the old average, plus what arrived at its cost.
          const next =
            current === null || held <= 0
              ? cost
              : current
                  .mul(held)
                  .add(cost.mul(line.quantity))
                  .div(held + line.quantity);
          averages.set(line.variantId, next.toDecimalPlaces(4));
          changed.add(line.variantId);
        }
        totals.set(line.variantId, held + line.quantity);
      }
      for (const variantId of changed) {
        await tx.productVariant.update({
          where: { id: variantId },
          data: { avgCost: averages.get(variantId) ?? null },
        });
      }
    } else {
      for (const line of lines) {
        unitCostOf.set(
          pairKey(line.locationId, line.variantId),
          averages.get(line.variantId) ?? null,
        );
      }
    }

    for (const part of chunks(lines)) {
      const values = Prisma.join(
        part.map(
          (line) =>
            Prisma.sql`(${line.locationId}::uuid, ${line.variantId}::uuid, ${after.get(pairKey(line.locationId, line.variantId))}::int)`,
        ),
      );
      await tx.$executeRaw`
        UPDATE stock_levels AS level
        SET qty_on_hand = next.qty, updated_at = now()
        FROM (VALUES ${values}) AS next (location_id, variant_id, qty)
        WHERE level.location_id = next.location_id AND level.variant_id = next.variant_id`;

      await tx.stockMovement.createMany({
        data: part.map((line) => {
          const key = pairKey(line.locationId, line.variantId);
          return {
            locationId: line.locationId,
            variantId: line.variantId,
            kind: posting.kind,
            quantity: line.quantity,
            qtyAfter: after.get(key) ?? 0,
            unitCost: unitCostOf.get(key) ?? null,
            referenceType: posting.reference?.type ?? null,
            referenceId: posting.reference?.id ?? null,
            createdById: posting.actorId,
          };
        }),
      });
    }
  }

  /**
   * Sets the quantity at which an item counts as low on stock at a location.
   * Not a change of stock, so no movement; the level row is made if missing.
   */
  async setReorderLevel(
    locationId: string,
    variantId: string,
    reorderLevel: number | null,
  ): Promise<void> {
    await this.prisma.stockLevel.upsert({
      where: { locationId_variantId: { locationId, variantId } },
      create: { locationId, variantId, reorderLevel },
      update: { reorderLevel },
    });
  }

  /**
   * Adds the ledger up and compares it with every level. Any difference
   * means something changed stock without going through `post()`.
   */
  async reconcile(): Promise<Reconciliation> {
    const [counted, mismatches] = await Promise.all([
      this.prisma.stockLevel.count(),
      this.prisma.$queryRaw<
        Array<{ location_code: string; sku: string; on_hand: number; ledger: bigint }>
      >`
        SELECT location.code AS location_code, variant.sku, COALESCE(level.qty_on_hand, 0) AS on_hand,
               COALESCE(ledger.total, 0)::bigint AS ledger
        FROM stock_levels AS level
        FULL OUTER JOIN (
          SELECT location_id, variant_id, SUM(quantity) AS total
          FROM stock_movements
          GROUP BY location_id, variant_id
        ) AS ledger USING (location_id, variant_id)
        JOIN locations AS location ON location.id = COALESCE(level.location_id, ledger.location_id)
        JOIN product_variants AS variant ON variant.id = COALESCE(level.variant_id, ledger.variant_id)
        WHERE COALESCE(level.qty_on_hand, 0) <> COALESCE(ledger.total, 0)
        ORDER BY location.code, variant.sku
        LIMIT 500`,
    ]);
    return {
      checkedAt: new Date().toISOString(),
      levels: counted,
      mismatches: mismatches.map((row) => ({
        locationCode: row.location_code,
        sku: row.sku,
        onHand: row.on_hand,
        ledger: Number(row.ledger),
      })),
    };
  }

  /**
   * Current average costs; locked when this posting will change them.
   *
   * The lock is NO KEY UPDATE, not UPDATE: making a level or movement row
   * takes a KEY SHARE lock on its variant (for the foreign key), and two
   * postings that both made a row and then both asked for UPDATE would wait
   * on each other for ever. Only `avg_cost` changes, never the key, so the
   * weaker lock is enough and does not clash with KEY SHARE.
   */
  private async averages(
    tx: Prisma.TransactionClient,
    variantIds: string[],
    lock: boolean,
  ): Promise<Map<string, Prisma.Decimal | null>> {
    const result = new Map<string, Prisma.Decimal | null>();
    for (const part of chunks(variantIds)) {
      const ids = Prisma.join(part.map((variantId) => Prisma.sql`${variantId}::uuid`));
      const rows = lock
        ? await tx.$queryRaw<Array<{ id: string; avg_cost: Prisma.Decimal | null }>>`
            SELECT id, avg_cost FROM product_variants WHERE id IN (${ids}) ORDER BY id FOR NO KEY UPDATE`
        : await tx.$queryRaw<Array<{ id: string; avg_cost: Prisma.Decimal | null }>>`
            SELECT id, avg_cost FROM product_variants WHERE id IN (${ids})`;
      for (const row of rows) {
        result.set(row.id, row.avg_cost === null ? null : new Prisma.Decimal(row.avg_cost));
      }
    }
    return result;
  }

  /** The refusal for a posting that would take more than is there, naming what ran short. */
  private async shortage(
    tx: Prisma.TransactionClient,
    short: StockLine[],
    onHand: Map<string, number>,
  ) {
    const [variants, locations] = await Promise.all([
      tx.productVariant.findMany({
        where: { id: { in: short.map((line) => line.variantId) } },
        select: { id: true, sku: true },
      }),
      tx.location.findMany({
        where: { id: { in: short.map((line) => line.locationId) } },
        select: { id: true, code: true },
      }),
    ]);
    const sku = new Map(variants.map((variant) => [variant.id, variant.sku]));
    const code = new Map(locations.map((location) => [location.id, location.code]));
    return rejection(
      HttpStatus.CONFLICT,
      'INSUFFICIENT_STOCK',
      'Not enough stock',
      short.map(
        (line) =>
          `${sku.get(line.variantId) ?? line.variantId} @ ${code.get(line.locationId) ?? line.locationId}: ` +
          `${onHand.get(pairKey(line.locationId, line.variantId)) ?? 0} on hand, ${-line.quantity} needed`,
      ),
    );
  }
}
