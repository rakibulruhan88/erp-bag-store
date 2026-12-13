import { Injectable, Logger } from '@nestjs/common';
import type { ReconciliationRunList } from '@bag-erp/shared';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { InventoryService } from './inventory.service.js';

/** How many mismatches a kept run lists; the count is always complete up to the check's own limit. */
const KEPT_DETAILS = 50;

/** Runs the stock check and keeps the result. */
@Injectable()
export class ReconciliationRunsService {
  private readonly logger = new Logger(ReconciliationRunsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly inventory: InventoryService,
  ) {}

  async record(trigger: 'NIGHTLY' | 'MANUAL'): Promise<void> {
    const result = await this.inventory.reconcile();
    await this.prisma.$transaction(async (tx) => {
      const run = await tx.reconciliationRun.create({
        data: {
          trigger,
          levels: result.levels,
          mismatches: result.mismatches.length,
          details: result.mismatches.slice(0, KEPT_DETAILS),
        },
        select: { id: true },
      });
      // A mismatch means stock was changed outside the ledger: worth a trace.
      if (result.mismatches.length > 0) {
        await this.audit.record(
          {
            action: 'stock.reconciliation_mismatch',
            actorUserId: null,
            entityType: 'reconciliation_run',
            entityId: run.id,
            after: { mismatches: result.mismatches.length, first: result.mismatches.slice(0, 5) },
          },
          tx,
        );
      }
    });
    if (result.mismatches.length > 0) {
      this.logger.warn(`Stock check found ${result.mismatches.length} mismatches`);
    }
  }

  async latest(limit = 10): Promise<ReconciliationRunList> {
    const rows = await this.prisma.reconciliationRun.findMany({
      orderBy: { ranAt: 'desc' },
      take: limit,
      select: { id: true, trigger: true, ranAt: true, levels: true, mismatches: true },
    });
    return { runs: rows.map((row) => ({ ...row, ranAt: row.ranAt.toISOString() })) };
  }
}
