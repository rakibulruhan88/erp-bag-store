import {
  addDays,
  apiErrorSchema,
  cashReportSchema,
  PERMISSIONS,
  purchaseReportSchema,
  saleSchema,
  salesReportSchema,
  shopToday,
  shiftSchema,
  stockReportSchema,
  type Permission,
} from '@bag-erp/shared';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { Prisma } from '../src/generated/prisma/client.js';
import { InventoryService } from '../src/modules/inventory/inventory.service.js';
import { createLocation, signIn } from './support/actors.js';
import { createTestApp, createUser, resetDatabase, type TestApp } from './support/app.js';

const P = PERMISSIONS;
const SELLER: Permission[] = [P.SALE_CREATE, P.SALE_VIEW, P.DISCOUNT_GIVE, P.SALE_RETURN];

describe('Sales report', () => {
  let context: TestApp;
  const http = () => request(context.app.getHttpServer());
  const call = (path: string, cookie: string) =>
    http().get(`/api/v1/${path}`).set('Cookie', cookie);
  const post = (path: string, cookie: string) =>
    http().post(`/api/v1/${path}`).set('Cookie', cookie);

  let s1: string;
  let s2: string;
  let black: string;
  let blue: string;
  let first: string;
  let second: string;
  let boss: string;
  let shifts: string[] = [];
  const today = shopToday();

  const sell = async (cookie: string, locationId: string, body: object) =>
    saleSchema.parse(
      (
        await post('sales', cookie)
          .send({
            idempotencyKey: randomUUID(),
            locationId,
            billDiscount: '0',
            cashTendered: null,
            note: null,
            ...body,
          })
          .expect(200)
      ).body,
    );
  const report = async (cookie: string, query = `from=${today}&to=${today}`) =>
    salesReportSchema.parse((await call(`reports/sales?${query}`, cookie).expect(200)).body);

  beforeAll(async () => {
    context = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(context.prisma);
    s1 = (await createLocation(context.prisma, 'S1')).id;
    s2 = (await createLocation(context.prisma, 'S2')).id;
    const category = await context.prisma.category.create({ data: { name: 'Backpack' } });
    const colours = await Promise.all(
      ['Black', 'Blue'].map((name) =>
        context.prisma.attributeValue.create({ data: { kind: 'COLOR', name } }),
      ),
    );
    const product = await context.prisma.product.create({
      data: {
        code: 'P00001',
        name: 'School Bag',
        categoryId: category.id,
        variants: {
          create: colours.map((colour, index) => ({
            position: index + 1,
            sku: `P00001-0${index + 1}`,
            retailPrice: index === 0 ? 1500 : 950,
            colorId: colour.id,
          })),
        },
      },
      include: { variants: { orderBy: { position: 'asc' } } },
    });
    [black, blue] = product.variants.map((variant) => variant.id) as [string, string];
    // Black costs 1000, blue 600.
    const inventory = context.app.get(InventoryService);
    await context.prisma.$transaction((tx) =>
      inventory.post(tx, {
        kind: 'OPENING',
        lines: [
          { locationId: s1, variantId: black, quantity: 10, unitCost: new Prisma.Decimal(1000) },
          { locationId: s1, variantId: blue, quantity: 10, unitCost: new Prisma.Decimal(600) },
          { locationId: s2, variantId: blue, quantity: 10, unitCost: new Prisma.Decimal(600) },
        ],
        actorId: null,
      }),
    );
    await createUser(context.prisma, { username: 'first', permissions: SELLER, locationId: s1 });
    first = await signIn(context.app, 'first');
    await createUser(context.prisma, { username: 'second', permissions: SELLER, locationId: s2 });
    second = await signIn(context.app, 'second');
    await createUser(context.prisma, {
      username: 'boss',
      permissions: [
        P.SALE_VIEW,
        P.COST_VIEW,
        P.STOCK_VIEW,
        P.PURCHASE_VIEW,
        P.PURCHASE_ORDER,
        P.PURCHASE_RECEIVE,
        P.SUPPLIER_PAY,
      ],
      locationId: null,
    });
    boss = await signIn(context.app, 'boss');
    shifts = [];
    for (const [cookie, locationId] of [
      [first, s1],
      [second, s2],
    ] as const) {
      shifts.push(
        shiftSchema.parse(
          (await post('shifts', cookie).send({ locationId, openingCash: '5000' }).expect(200)).body,
        ).id,
      );
    }
  });

  afterAll(async () => {
    await context.app.close();
  });

  /**
   * Store 1: two black and a blue, 150 off the bill, 3800 cash; one black
   * brought back (1443.04). Store 2: one blue with 450 off, 500 by card, below
   * its 600 cost. One more blue at Store 1 yesterday, 950.
   */
  async function makeSales() {
    const big = await sell(first, s1, {
      lines: [
        { variantId: black, quantity: 2, discount: '0' },
        { variantId: blue, quantity: 1, discount: '0' },
      ],
      billDiscount: '150',
      payments: [{ method: 'CASH', amount: '3800', reference: null }],
      expectedTotal: '3800',
    });
    await post('sale-returns', first)
      .send({
        idempotencyKey: randomUUID(),
        locationId: s1,
        saleId: big.id,
        lines: [{ saleLineId: big.lines[0]?.saleLineId, quantity: 1 }],
        toAccount: '0',
        refund: { method: 'CASH', amount: '1443.04', reference: null },
        exchange: '0',
        reason: null,
      })
      .expect(200);
    await sell(second, s2, {
      lines: [{ variantId: blue, quantity: 1, discount: '0' }],
      billDiscount: '450',
      payments: [{ method: 'CARD', amount: '500', reference: 'VISA-1' }],
      expectedTotal: '500',
    });
    const old = await sell(first, s1, {
      lines: [{ variantId: blue, quantity: 1, discount: '0' }],
      payments: [{ method: 'CASH', amount: '950', reference: null }],
      expectedTotal: '950',
    });
    await context.prisma.sale.update({
      where: { id: old.id },
      data: { createdAt: new Date(Date.now() - 86_400_000) },
    });
  }

  it('adds up to the hand-worked figures, with profit after returns and the day before', async () => {
    await makeSales();
    const result = await report(boss);

    expect(result.figures).toEqual({
      sales: '4300.00',
      count: 2,
      units: 4,
      discount: '600.00',
      returns: '1443.04',
      net: '2856.96',
      credit: '0.00',
      // 2856.96 less cost 3200 (2×1000 + 600 + 600), plus the 1000 cost of the black brought back.
      profit: '656.96',
    });
    expect(result.previousFigures).toMatchObject({ sales: '950.00', count: 1 });
    expect(result.previous).toEqual({ from: addDays(today, -1), to: addDays(today, -1) });
    expect(result.days).toEqual([{ date: today, sales: '4300.00', count: 2, previous: '950.00' }]);

    expect(result.byLocation.map((row) => [row.code, row.sales, row.profit])).toEqual([
      ['S1', '3800.00', '1200.00'],
      ['S2', '500.00', '-100.00'],
    ]);
    expect(result.byMethod).toEqual([
      { method: 'CASH', amount: '3800.00' },
      { method: 'CARD', amount: '500.00' },
    ]);
    expect(result.topProducts.map((row) => [row.code, row.sales, row.units])).toEqual([
      ['P00001', '4300.00', 4],
    ]);
    expect(result.bySeller.map((row) => row.sales)).toEqual(['3800.00', '500.00']);
    expect(result.belowCost).toEqual([
      expect.objectContaining({
        sku: 'P00001-02',
        paidEach: '500.00',
        costEach: '600.00',
        loss: '100.00',
      }),
    ]);
  });

  it('shows a store reader only their store, without profit or losses on cost', async () => {
    await makeSales();
    const own = await report(second);
    expect(own.locations.map((place) => place.code)).toEqual(['S2']);
    expect(own.figures.sales).toBe('500.00');
    expect(own.figures).not.toHaveProperty('profit');
    expect(own.belowCost).toBeUndefined();

    const refused = await call(
      `reports/sales?from=${today}&to=${today}&locationId=${s1}`,
      second,
    ).expect(403);
    expect(apiErrorSchema.parse(refused.body).reason).toBe('PERMISSION_DENIED');
    await call(`reports/sales?from=${today}&to=${addDays(today, -3)}`, boss).expect(400);
    await call(`reports/sales?from=${addDays(today, -400)}&to=${today}`, boss).expect(400);
  });

  it('lists what sits on the shelf unsold, and exports the report to Excel', async () => {
    const quiet = await report(boss);
    expect(quiet.slowProducts.map((row) => [row.code, row.units, row.onHand])).toEqual([
      ['P00001', 0, 30],
    ]);

    const file = await call(`reports/sales/export?from=${today}&to=${today}`, boss)
      .buffer(true)
      .parse((response, done) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('end', () => done(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(file.headers['content-type']).toContain('spreadsheetml');
    expect(await context.prisma.dataTransfer.count({ where: { kind: 'SALES_REPORT' } })).toBe(1);
  });

  it('shows stock on hand and its value, what moved and why, and what runs low', async () => {
    await sell(first, s1, {
      lines: [{ variantId: black, quantity: 2, discount: '0' }],
      payments: [{ method: 'CASH', amount: '3000', reference: null }],
      expectedTotal: '3000',
    });
    await context.prisma.stockLevel.update({
      where: { locationId_variantId: { locationId: s1, variantId: black } },
      data: { reorderLevel: 8 },
    });
    const stock = stockReportSchema.parse(
      (await call(`reports/stock?from=${today}&to=${today}`, boss).expect(200)).body,
    );
    // Store 1: 8 black and 10 blue; Store 2: 10 blue.
    expect(
      stock.byLocation.map((row) => [row.location.code, row.units, row.costValue, row.retailValue]),
    ).toEqual([
      ['S1', 18, '14000.00', '21500.00'],
      ['S2', 10, '6000.00', '9500.00'],
    ]);
    expect(stock.movements).toEqual([
      { kind: 'OPENING', in: 30, out: 0 },
      { kind: 'SALE', in: 0, out: 2 },
    ]);
    expect(stock.days).toEqual([{ date: today, in: 30, out: 2 }]);
    expect(stock.lowStockCount).toBe(1);
    expect(stock.lowStock[0]).toMatchObject({ sku: 'P00001-01', onHand: 8, reorderLevel: 8 });
    expect(stock.transfers).toEqual({
      sent: 0,
      sentUnits: 0,
      received: 0,
      inTransit: 0,
      inTransitUnits: 0,
      short: 0,
    });
    // Selling is not seeing stock.
    await call(`reports/stock?from=${today}&to=${today}`, second).expect(403);
  });

  it('totals bills, payments and what is owed to each supplier', async () => {
    const supplier = await post('suppliers', boss)
      .send({
        name: 'Padma Bag House',
        phone: '01700000000',
        address: null,
        note: null,
        paymentTermDays: 15,
        openingBalance: '3000',
      })
      .expect(200);
    const supplierId: string = supplier.body.id;
    await post('goods-receipts', boss)
      .send({
        supplierId,
        locationId: s1,
        orderId: null,
        supplierBillNo: null,
        billDate: today,
        note: null,
        discount: '0',
        transportCost: '0',
        payNow: null,
        lines: [{ variantId: black, quantity: 5, unitPrice: '800' }],
      })
      .expect(200);
    await post('supplier-payments', boss)
      .send({
        supplierId,
        amount: '1000',
        method: 'CASH',
        reference: null,
        paidOn: today,
        note: null,
      })
      .expect(200);

    const result = purchaseReportSchema.parse(
      (await call(`reports/purchases?from=${today}&to=${today}`, boss).expect(200)).body,
    );
    expect(result.figures).toEqual({
      received: '4000.00',
      receiptCount: 1,
      returned: '0.00',
      paid: '1000.00',
    });
    expect(result.previousFigures.received).toBe('0.00');
    expect(result.owed).toBe('6000.00');
    expect(result.days).toEqual([{ date: today, received: '4000.00', previous: '0.00' }]);
    expect(result.bySupplier).toEqual([
      expect.objectContaining({
        name: 'Padma Bag House',
        received: '4000.00',
        paid: '1000.00',
        owed: '6000.00',
      }),
    ]);
    // Costs and purchases are not a seller's to see.
    await call(`reports/purchases?from=${today}&to=${today}`, second).expect(403);
  });

  it('adds up the drawers day by day and lists the counts that did not match', async () => {
    await makeSales();
    // Store 2 counts 4990 against the 5000 it should hold: 10 short.
    await post(`shifts/${shifts[1] ?? ''}/close`, second)
      .send({ countedCash: '4990', note: null })
      .expect(200);
    const result = cashReportSchema.parse(
      (await call(`reports/cash?from=${today}&to=${today}`, boss).expect(200)).body,
    );
    // Store 1: 5000 opening + 4750 cash sales (the moved sale stays in its shift) − 1443.04 refunded.
    expect(result.totals).toEqual({
      shifts: 2,
      opening: '10000.00',
      cashSales: '4750.00',
      collected: '0.00',
      refunded: '1443.04',
      cashIn: '0.00',
      cashOut: '0.00',
      expected: '13306.96',
      counted: '4990.00',
      difference: '-10.00',
      open: 1,
    });
    expect(result.days.map((row) => [row.location.code, row.expected])).toEqual([
      ['S1', '8306.96'],
      ['S2', '5000.00'],
    ]);
    expect(result.mismatches).toEqual([
      expect.objectContaining({
        location: expect.objectContaining({ code: 'S2' }),
        difference: '-10.00',
      }),
    ]);
    // A store reader sees only their own drawers.
    const own = cashReportSchema.parse(
      (await call(`reports/cash?from=${today}&to=${today}`, second).expect(200)).body,
    );
    expect(own.locations.map((place) => place.code)).toEqual(['S2']);
  });

  it('exports the audit trail as CSV for those who read it, and records the export', async () => {
    await createUser(context.prisma, {
      username: 'auditor',
      permissions: [P.AUDIT_VIEW],
      locationId: null,
    });
    const auditor = await signIn(context.app, 'auditor');
    const csv = await call(`audit-logs/export?from=${today}&to=${today}`, auditor).expect(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.text.startsWith('\uFEFF"Time (Dhaka)","Action"')).toBe(true);
    expect(await context.prisma.auditLog.count({ where: { action: 'audit.export' } })).toBe(1);
    await call('audit-logs/export', boss).expect(403);
  });
});
