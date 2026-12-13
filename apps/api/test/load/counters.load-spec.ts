import {
  PERMISSIONS,
  saleSchema,
  salesReportSchema,
  shiftSchema,
  shopToday,
  type Permission,
} from '@bag-erp/shared';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { InventoryService } from '../../src/modules/inventory/inventory.service.js';
import { createLocation, signIn } from '../support/actors.js';
import { createTestApp, createUser, resetDatabase, type TestApp } from '../support/app.js';

/**
 * A busy day squeezed into a minute: three stores, two counters each, all
 * selling at once from the same stock records, while the head office keeps
 * reading the sales report. Afterwards every unit must be accounted for.
 *
 *   pnpm --filter @bag-erp/api test:load
 *
 * Tune with LOAD_SALES (sales per counter, default 40) and LOAD_COUNTERS
 * (counters per store, default 2).
 */
const SALES_PER_COUNTER = Number(process.env.LOAD_SALES ?? 40);
const COUNTERS_PER_STORE = Number(process.env.LOAD_COUNTERS ?? 2);
const PRODUCTS = 30;
const OPENING = 5000;
const P = PERMISSIONS;
const SELLER: Permission[] = [P.SALE_CREATE, P.SALE_VIEW, P.STOCK_VIEW, P.DISCOUNT_GIVE];

type Timing = { route: string; ms: number; status: number };

const percentile = (values: number[], share: number) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))] ?? 0;
};

describe('Three stores selling at once', () => {
  let context: TestApp;
  const http = () => request(context.app.getHttpServer());
  const timings: Timing[] = [];

  const timed = async (route: string, send: () => request.Test) => {
    const started = performance.now();
    const response = await send();
    timings.push({ route, ms: performance.now() - started, status: response.status });
    return response;
  };

  beforeAll(async () => {
    context = await createTestApp();
    await resetDatabase(context.prisma);
  }, 120_000);

  afterAll(async () => {
    await context.app.close();
  });

  it('keeps every sale and every unit, at counter speed', async () => {
    const stores = await Promise.all(
      ['S1', 'S2', 'S3'].map((code) => createLocation(context.prisma, code)),
    );
    const category = await context.prisma.category.create({ data: { name: 'Backpack' } });
    const colour = await context.prisma.attributeValue.create({
      data: { kind: 'COLOR', name: 'Black' },
    });
    const variants: Array<{ id: string; price: number }> = [];
    for (let index = 1; index <= PRODUCTS; index += 1) {
      const price = 500 + index * 50;
      const product = await context.prisma.product.create({
        data: {
          code: `P${String(index).padStart(5, '0')}`,
          name: `Bag ${index}`,
          categoryId: category.id,
          variants: {
            create: [
              {
                position: 1,
                sku: `P${String(index).padStart(5, '0')}-01`,
                retailPrice: price,
                colorId: colour.id,
              },
            ],
          },
        },
        include: { variants: true },
      });
      variants.push({ id: product.variants[0]?.id ?? '', price });
    }
    const inventory = context.app.get(InventoryService);
    await context.prisma.$transaction((tx) =>
      inventory.post(tx, {
        kind: 'OPENING',
        lines: stores.flatMap((store) =>
          variants.map((variant) => ({
            locationId: store.id,
            variantId: variant.id,
            quantity: OPENING,
            unitCost: null,
          })),
        ),
        actorId: null,
      }),
    );

    const counters: Array<{ cookie: string; locationId: string }> = [];
    for (const store of stores) {
      for (let seat = 1; seat <= COUNTERS_PER_STORE; seat += 1) {
        const username = `cashier.${store.code.toLowerCase()}.${seat}`;
        await createUser(context.prisma, {
          username,
          roleKey: `seller_${store.code}`,
          permissions: SELLER,
          locationId: store.id,
        });
        const cookie = await signIn(context.app, username);
        shiftSchema.parse(
          (
            await http()
              .post('/api/v1/shifts')
              .set('Cookie', cookie)
              .send({ locationId: store.id, openingCash: '0' })
              .expect(200)
          ).body,
        );
        counters.push({ cookie, locationId: store.id });
      }
    }
    await createUser(context.prisma, {
      username: 'headoffice',
      permissions: [P.SALE_VIEW, P.COST_VIEW, P.STOCK_VIEW],
      locationId: null,
    });
    const headOffice = await signIn(context.app, 'headoffice');

    const sold = new Map<string, number>();
    const failures: string[] = [];
    let running = true;

    const sellAll = async ({ cookie, locationId }: { cookie: string; locationId: string }) => {
      for (let count = 0; count < SALES_PER_COUNTER; count += 1) {
        // One to four bags, the popular ones most often, so counters collide on the same rows.
        const picked = Array.from(
          { length: 1 + Math.floor(Math.random() * 4) },
          () => variants[Math.floor(Math.random() ** 2 * variants.length)] ?? variants[0],
        );
        const lines = new Map<string, { variantId: string; quantity: number; price: number }>();
        for (const variant of picked) {
          if (!variant) continue;
          const line = lines.get(variant.id) ?? {
            variantId: variant.id,
            quantity: 0,
            price: variant.price,
          };
          line.quantity += 1;
          lines.set(variant.id, line);
        }
        const total = [...lines.values()].reduce(
          (sum, line) => sum + line.price * line.quantity,
          0,
        );
        const response = await timed('POST /sales', () =>
          http()
            .post('/api/v1/sales')
            .set('Cookie', cookie)
            .send({
              idempotencyKey: randomUUID(),
              locationId,
              lines: [...lines.values()].map(({ variantId, quantity }) => ({
                variantId,
                quantity,
                discount: '0',
              })),
              billDiscount: '0',
              payments: [{ method: 'CASH', amount: total.toFixed(2), reference: null }],
              cashTendered: null,
              expectedTotal: total.toFixed(2),
              note: null,
            }),
        );
        if (response.status !== 200) {
          failures.push(`${response.status} ${JSON.stringify(response.body)}`);
          continue;
        }
        saleSchema.parse(response.body);
        for (const line of lines.values()) {
          const key = `${locationId}:${line.variantId}`;
          sold.set(key, (sold.get(key) ?? 0) + line.quantity);
        }
      }
    };

    const readReports = async () => {
      const today = shopToday();
      while (running) {
        const response = await timed('GET /reports/sales', () =>
          http()
            .get('/api/v1/reports/sales')
            .set('Cookie', headOffice)
            .query({ from: today, to: today }),
        );
        if (response.status !== 200) {
          failures.push(`report ${response.status}`);
        } else {
          salesReportSchema.parse(response.body);
        }
        await timed('GET /inventory/levels', () =>
          http().get('/api/v1/inventory/levels').set('Cookie', headOffice).query({ pageSize: 50 }),
        );
      }
    };

    const started = performance.now();
    const reader = readReports();
    await Promise.all(counters.map(sellAll));
    running = false;
    await reader;
    const seconds = (performance.now() - started) / 1000;

    // Every sale went in, and stock moved by exactly what was sold.
    expect(failures).toEqual([]);
    const posted = await context.prisma.sale.count({ where: { status: 'POSTED' } });
    expect(posted).toBe(counters.length * SALES_PER_COUNTER);
    for (const store of stores) {
      for (const variant of variants) {
        const level = await context.prisma.stockLevel.findUniqueOrThrow({
          where: { locationId_variantId: { locationId: store.id, variantId: variant.id } },
        });
        expect(level.qtyOnHand).toBe(OPENING - (sold.get(`${store.id}:${variant.id}`) ?? 0));
      }
    }
    const check = await inventory.reconcile();
    expect(check.mismatches).toEqual([]);

    const report = (route: string) => {
      const times = timings.filter((timing) => timing.route === route).map((timing) => timing.ms);
      return `${route}: ${times.length} calls, p50 ${percentile(times, 0.5).toFixed(0)} ms, p95 ${percentile(times, 0.95).toFixed(0)} ms, max ${Math.max(...times).toFixed(0)} ms`;
    };
    // Written past Vitest's console capture, so the figures show on every run.
    process.stderr.write(
      [
        `${counters.length} counters, ${posted} sales in ${seconds.toFixed(1)} s (${(posted / seconds).toFixed(1)} sales/s)`,
        report('POST /sales'),
        report('GET /reports/sales'),
        report('GET /inventory/levels'),
      ].join('\n') + '\n',
    );
    // A counter must not keep a customer waiting.
    const saleTimes = timings
      .filter((timing) => timing.route === 'POST /sales')
      .map((timing) => timing.ms);
    expect(percentile(saleTimes, 0.95)).toBeLessThan(1000);
  }, 600_000);
});
