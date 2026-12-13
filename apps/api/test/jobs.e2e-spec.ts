import { PERMISSIONS, reconciliationRunListSchema } from '@bag-erp/shared';
import { vi } from 'vitest';
import request from 'supertest';
import { JobsService, STOCK_CHECK_QUEUE } from '../src/modules/jobs/jobs.service.js';
import { ReconciliationRunsService } from '../src/modules/inventory/reconciliation-runs.service.js';
import { signIn } from './support/actors.js';
import { createTestApp, createUser, resetDatabase, type TestApp } from './support/app.js';

// Only this file runs the queue. The configuration is read when the app
// module is imported, so this has to happen before any import.
vi.hoisted(() => {
  process.env.JOBS_ENABLED = 'true';
});

/** Waits for `check` to hold, asking again every quarter second. */
async function eventually(check: () => Promise<boolean>, timeoutMs = 20_000): Promise<void> {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    if (await check()) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error('Timed out waiting');
}

describe('Background jobs', () => {
  let context: TestApp;

  beforeAll(async () => {
    context = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(context.prisma);
  });

  afterAll(async () => {
    await context.app.close();
  });

  it('schedules the nightly stock check in the shop time zone', async () => {
    const rows = await context.prisma.$queryRaw<Array<{ cron: string; timezone: string }>>`
      SELECT cron, timezone FROM pgboss.schedule WHERE name = ${STOCK_CHECK_QUEUE}`;
    expect(rows).toEqual([{ cron: '30 2 * * *', timezone: 'Asia/Dhaka' }]);
  });

  it('runs a queued stock check and keeps the result', async () => {
    const id = await context.app.get(JobsService).queueStockCheck();
    expect(id).toEqual(expect.any(String));
    await eventually(async () => (await context.prisma.reconciliationRun.count()) === 1);
    const run = await context.prisma.reconciliationRun.findFirstOrThrow();
    expect(run).toMatchObject({ trigger: 'NIGHTLY', mismatches: 0 });
  });

  it('lists kept checks to those who see the system', async () => {
    await context.app.get(ReconciliationRunsService).record('MANUAL');
    await createUser(context.prisma, {
      username: 'admin',
      permissions: [PERMISSIONS.SYSTEM_VIEW],
    });
    const cookie = await signIn(context.app, 'admin');
    const response = await request(context.app.getHttpServer())
      .get('/api/v1/inventory/reconciliation/runs')
      .set('Cookie', cookie)
      .expect(200);
    const list = reconciliationRunListSchema.parse(response.body);
    expect(list.runs).toHaveLength(1);
    expect(list.runs[0]).toMatchObject({ trigger: 'MANUAL', mismatches: 0 });

    await createUser(context.prisma, { username: 'clerk', permissions: [] });
    await request(context.app.getHttpServer())
      .get('/api/v1/inventory/reconciliation/runs')
      .set('Cookie', await signIn(context.app, 'clerk'))
      .expect(403);
  });

  it('records a mismatch when stock was changed outside the ledger', async () => {
    const location = await context.prisma.location.create({
      data: { code: 'S1', name: 'Store 1', type: 'STORE' },
    });
    const category = await context.prisma.category.create({ data: { name: 'Bags' } });
    const product = await context.prisma.product.create({
      data: {
        code: 'P00001',
        name: 'Bag',
        categoryId: category.id,
        variants: { create: [{ position: 1, sku: 'P00001-01', retailPrice: 100 }] },
      },
      include: { variants: true },
    });
    // Written behind the ledger's back, as a bug or a hand edit would.
    await context.prisma.stockLevel.create({
      data: { locationId: location.id, variantId: product.variants[0]?.id ?? '', qtyOnHand: 4 },
    });

    await context.app.get(ReconciliationRunsService).record('MANUAL');
    const run = await context.prisma.reconciliationRun.findFirstOrThrow();
    expect(run.mismatches).toBe(1);
    const audit = await context.prisma.auditLog.findFirst({
      where: { action: 'stock.reconciliation_mismatch' },
    });
    expect(audit).not.toBeNull();
  });
});
