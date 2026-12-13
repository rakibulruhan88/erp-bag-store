import {
  agingPageSchema,
  apiErrorSchema,
  customerSchema,
  PERMISSIONS,
  productSchema,
  saleSchema,
  type Permission,
} from '@bag-erp/shared';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { InventoryService } from '../src/modules/inventory/inventory.service.js';
import { createLocation, signIn } from './support/actors.js';
import {
  createTestApp,
  createUser,
  resetDatabase,
  TEST_PASSWORD,
  type TestApp,
} from './support/app.js';

const P = PERMISSIONS;
const SELLER: Permission[] = [
  P.SALE_CREATE,
  P.SALE_VIEW,
  P.DISCOUNT_GIVE,
  P.CUSTOMER_VIEW,
  P.CUSTOMER_MANAGE,
  P.CREDIT_GIVE,
  P.CATALOG_VIEW,
];
const MANAGER: Permission[] = [...SELLER, P.SALE_PRICE_OVERRIDE, P.CREDIT_OVER_LIMIT];
const DAY = 86_400_000;

describe('Wholesale: price lists, quantity steps, hand prices, credit limits, aging', () => {
  let context: TestApp;
  const http = () => request(context.app.getHttpServer());
  const reasonOf = (body: unknown) => apiErrorSchema.parse(body).reason;
  const detailsOf = (body: unknown) => apiErrorSchema.parse(body).details;
  const call = (method: 'get' | 'post' | 'put', path: string, cookie: string) =>
    http()[method](`/api/v1/${path}`).set('Cookie', cookie);

  let s1: string;
  let warehouse: string;
  let productId: string;
  let black: string;
  let blue: string;
  let cashier: string;
  let manager: string;
  let boss: string;

  const openShift = (cookie: string, locationId = s1) =>
    call('post', 'shifts', cookie).send({ locationId, openingCash: '0' });
  const sale = (cookie: string, body: object) =>
    call('post', 'sales', cookie).send({
      idempotencyKey: randomUUID(),
      locationId: s1,
      billDiscount: '0',
      cashTendered: null,
      note: null,
      ...body,
    });
  const addCustomer = async (cookie: string, phone: string, extra: object = {}) =>
    customerSchema.parse(
      (
        await call('post', 'customers', cookie)
          .send({
            name: `Customer ${phone}`,
            phone,
            address: 'Shop 12, New Market',
            note: null,
            kind: 'WHOLESALE',
            openingBalance: '0',
            ...extra,
          })
          .expect(200)
      ).body,
    );
  const setTiers = (cookie: string, tiers: object[], variantId = black) =>
    call('put', `catalog/products/${productId}/tiers`, cookie).send({
      variants: [{ variantId, tiers }],
    });

  beforeAll(async () => {
    context = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(context.prisma);
    s1 = (await createLocation(context.prisma, 'S1')).id;
    warehouse = (await createLocation(context.prisma, 'WH', 'WAREHOUSE')).id;
    const category = await context.prisma.category.create({ data: { name: 'Backpack' } });
    const [blackColour, blueColour] = await Promise.all(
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
          create: [
            {
              position: 1,
              sku: 'P00001-01',
              retailPrice: 1500,
              wholesalePrice: 1200,
              minPrice: 1100,
              colorId: blackColour?.id ?? null,
            },
            { position: 2, sku: 'P00001-02', retailPrice: 950, colorId: blueColour?.id ?? null },
          ],
        },
      },
      include: { variants: { orderBy: { position: 'asc' } } },
    });
    productId = product.id;
    [black, blue] = product.variants.map((variant) => variant.id) as [string, string];
    const inventory = context.app.get(InventoryService);
    await context.prisma.$transaction((tx) =>
      inventory.post(tx, {
        kind: 'OPENING',
        lines: [
          { locationId: s1, variantId: black, quantity: 100, unitCost: null },
          { locationId: s1, variantId: blue, quantity: 100, unitCost: null },
          { locationId: warehouse, variantId: black, quantity: 50, unitCost: null },
        ],
        actorId: null,
      }),
    );
    await createUser(context.prisma, { username: 'cashier', permissions: SELLER, locationId: s1 });
    cashier = await signIn(context.app, 'cashier');
    await createUser(context.prisma, { username: 'manager', permissions: MANAGER, locationId: s1 });
    manager = await signIn(context.app, 'manager');
    await createUser(context.prisma, {
      username: 'boss',
      permissions: [...MANAGER, P.PRICE_UPDATE, P.CREDIT_LIMIT, P.CUSTOMER_COLLECT],
      locationId: null,
    });
    boss = await signIn(context.app, 'boss');
  });

  afterAll(async () => {
    await context.app.close();
  });

  describe('quantity steps', () => {
    it('saves steps below the wholesale price, cheaper with more pieces, and shows them', async () => {
      expect(
        reasonOf((await setTiers(boss, [{ minQuantity: 10, price: '1200' }]).expect(400)).body),
      ).toBe('TIER_NOT_BELOW');
      expect(
        reasonOf(
          (
            await setTiers(boss, [
              { minQuantity: 10, price: '1100' },
              { minQuantity: 50, price: '1150' },
            ]).expect(400)
          ).body,
        ),
      ).toBe('TIER_ORDER');
      // Catalogue access alone does not change prices.
      await setTiers(cashier, [{ minQuantity: 10, price: '1100' }]).expect(403);

      const saved = productSchema.parse(
        (
          await setTiers(boss, [
            { minQuantity: 50, price: '1050' },
            { minQuantity: 10, price: '1100' },
          ]).expect(200)
        ).body,
      );
      expect(saved.variants[0]?.tiers).toEqual([
        { minQuantity: 10, price: '1100.00' },
        { minQuantity: 50, price: '1050.00' },
      ]);
      const audit = await context.prisma.auditLog.findMany({ where: { action: 'price.tiers' } });
      expect(audit).toHaveLength(1);

      // Saving the same steps again records nothing new; an empty list clears them.
      await setTiers(boss, [
        { minQuantity: 10, price: '1100' },
        { minQuantity: 50, price: '1050' },
      ]).expect(200);
      expect(await context.prisma.auditLog.count({ where: { action: 'price.tiers' } })).toBe(1);
      const cleared = productSchema.parse((await setTiers(boss, []).expect(200)).body);
      expect(cleared.variants[0]?.tiers).toEqual([]);
    });
  });

  describe('price lists', () => {
    it('sells to a wholesale customer at wholesale and step prices, to others at retail', async () => {
      await setTiers(boss, [{ minQuantity: 10, price: '1100' }]).expect(200);
      await openShift(cashier).expect(200);
      const buyer = await addCustomer(cashier, '01711000001');

      // 12 black reach the 10-piece step (1100); blue has no wholesale price: retail.
      const wholesale = saleSchema.parse(
        (
          await sale(cashier, {
            customerId: buyer.id,
            lines: [
              { variantId: black, quantity: 12, discount: '0' },
              { variantId: blue, quantity: 2, discount: '0' },
            ],
            payments: [{ method: 'CASH', amount: '15100', reference: null }],
            expectedTotal: '15100',
          }).expect(200)
        ).body,
      );
      expect(wholesale.priceList).toBe('WHOLESALE');
      expect(wholesale.lines.map((line) => [line.unitPrice, line.listPrice])).toEqual([
        ['1100.00', '1100.00'],
        ['950.00', '950.00'],
      ]);
      expect(wholesale.customerContact).toEqual({
        phone: '01711000001',
        address: 'Shop 12, New Market',
      });

      // Under the step: the wholesale price.
      const few = saleSchema.parse(
        (
          await sale(cashier, {
            customerId: buyer.id,
            lines: [{ variantId: black, quantity: 3, discount: '0' }],
            payments: [{ method: 'CASH', amount: '3600', reference: null }],
            expectedTotal: '3600',
          }).expect(200)
        ).body,
      );
      expect(few.lines[0]?.unitPrice).toBe('1200.00');

      // No customer: retail.
      const walkIn = saleSchema.parse(
        (
          await sale(cashier, {
            lines: [{ variantId: black, quantity: 12, discount: '0' }],
            payments: [{ method: 'CASH', amount: '18000', reference: null }],
            expectedTotal: '18000',
          }).expect(200)
        ).body,
      );
      expect(walkIn.priceList).toBe('RETAIL');
    });

    it('sells from the warehouse, but not from a factory', async () => {
      await openShift(boss, warehouse).expect(200);
      const factory = (await createLocation(context.prisma, 'FA', 'FACTORY')).id;
      await createUser(context.prisma, {
        username: 'maker',
        permissions: SELLER,
        locationId: factory,
      });
      const maker = await signIn(context.app, 'maker');
      expect(reasonOf((await openShift(maker, factory).expect(400)).body)).toBe('NOT_A_STORE');

      const buyer = await addCustomer(boss, '01711000002');
      const sold = saleSchema.parse(
        (
          await sale(boss, {
            locationId: warehouse,
            customerId: buyer.id,
            lines: [{ variantId: black, quantity: 20, discount: '0' }],
            payments: [{ method: 'BANK', amount: '24000', reference: 'DBBL-55' }],
            expectedTotal: '24000',
          }).expect(200)
        ).body,
      );
      expect(sold.location.id).toBe(warehouse);
      const level = await context.prisma.stockLevel.findUnique({
        where: { locationId_variantId: { locationId: warehouse, variantId: black } },
      });
      expect(level?.qtyOnHand).toBe(30);
    });
  });

  describe('prices typed by hand', () => {
    it('only on a wholesale sale, only with the permission, held to the lowest price', async () => {
      const buyer = await addCustomer(manager, '01711000003');
      const walkIn = {
        lines: [{ variantId: black, quantity: 2, discount: '0', unitPrice: '1400' }],
        payments: [{ method: 'CASH', amount: '2800', reference: null }],
        expectedTotal: '2800',
      };
      await openShift(cashier).expect(200);
      expect(reasonOf((await sale(cashier, walkIn).expect(400)).body)).toBe('PRICE_TYPED_RETAIL');

      const typed = {
        customerId: buyer.id,
        lines: [{ variantId: black, quantity: 2, discount: '0', unitPrice: '1150' }],
        payments: [{ method: 'CASH', amount: '2300', reference: null }],
        expectedTotal: '2300',
      };
      expect(reasonOf((await sale(cashier, typed).expect(403)).body)).toBe(
        'PRICE_OVERRIDE_NOT_ALLOWED',
      );
      // The list price typed in again is no change at all.
      await sale(cashier, {
        ...typed,
        lines: [{ variantId: black, quantity: 2, discount: '0', unitPrice: '1200' }],
        payments: [{ method: 'CASH', amount: '2400', reference: null }],
        expectedTotal: '2400',
      }).expect(200);

      await openShift(manager).expect(200);
      const sold = saleSchema.parse((await sale(manager, typed).expect(200)).body);
      expect(sold.lines[0]).toMatchObject({ unitPrice: '1150.00', listPrice: '1200.00' });
      const audit = await context.prisma.auditLog.findFirstOrThrow({
        where: { action: 'sale.create', entityId: sold.id },
      });
      expect(JSON.stringify(audit.after)).toContain('typedPrices');

      // Below the lowest price (1100) needs a PIN, even for the manager.
      expect(
        reasonOf(
          (
            await sale(manager, {
              ...typed,
              lines: [{ variantId: black, quantity: 2, discount: '0', unitPrice: '1000' }],
              payments: [{ method: 'CASH', amount: '2000', reference: null }],
              expectedTotal: '2000',
            }).expect(403)
          ).body,
        ),
      ).toBe('BELOW_MIN_PRICE');
    });
  });

  describe('credit limits', () => {
    it('only those with credit.limit set one; leaving it out keeps it', async () => {
      await call('post', 'customers', cashier)
        .send({
          name: 'Rahim Traders',
          phone: '01711000004',
          address: null,
          note: null,
          kind: 'WHOLESALE',
          openingBalance: '0',
          creditLimit: '5000',
        })
        .expect(403);
      const buyer = await addCustomer(boss, '01711000004', { creditLimit: '5000', creditDays: 30 });
      expect(buyer).toMatchObject({ creditLimit: '5000.00', creditDays: 30 });

      // A cashier may still change the name; the limit stays.
      const renamed = customerSchema.parse(
        (
          await call('put', `customers/${buyer.id}`, cashier)
            .send({
              name: 'Rahim Traders',
              phone: '01711000004',
              address: null,
              note: null,
              kind: 'WHOLESALE',
              isActive: true,
            })
            .expect(200)
        ).body,
      );
      expect(renamed).toMatchObject({ name: 'Rahim Traders', creditLimit: '5000.00' });
      const changeLimit = (cookie: string) =>
        call('put', `customers/${buyer.id}`, cookie).send({
          name: 'Rahim Traders',
          phone: '01711000004',
          address: null,
          note: null,
          kind: 'WHOLESALE',
          isActive: true,
          creditLimit: '9000',
        });
      expect(reasonOf((await changeLimit(cashier).expect(403)).body)).toBe(
        'CREDIT_LIMIT_NOT_ALLOWED',
      );
      await changeLimit(boss).expect(200);
    });

    it('refuses credit past the limit without a manager, and lets a manager approve it', async () => {
      const buyer = await addCustomer(boss, '01711000005', {
        creditLimit: '5000',
        openingBalance: '3000',
      });
      await openShift(cashier).expect(200);
      const onCredit = (amount: string, extra: object = {}) =>
        sale(cashier, {
          customerId: buyer.id,
          lines: [{ variantId: blue, quantity: Number(amount) / 950, discount: '0' }],
          payments: [{ method: 'CREDIT', amount, reference: null }],
          expectedTotal: amount,
          ...extra,
        });

      // 3000 + 1900 = 4900: within.
      await onCredit('1900').expect(200);
      // 4900 + 950 = 5850: over.
      const refused = await onCredit('950').expect(403);
      expect(reasonOf(refused.body)).toBe('CREDIT_LIMIT_EXCEEDED');
      expect(detailsOf(refused.body)).toEqual(['5000.00', '4900.00']);

      // A cashier's PIN does not approve it; the manager's does.
      await call('put', 'me/approval-pin', cashier)
        .send({ pin: '1357', password: TEST_PASSWORD })
        .expect(204);
      await onCredit('950', { approval: { username: 'cashier', pin: '1357' } }).expect(403);
      await call('put', 'me/approval-pin', manager)
        .send({ pin: '2468', password: TEST_PASSWORD })
        .expect(204);
      const approved = saleSchema.parse(
        (await onCredit('950', { approval: { username: 'manager', pin: '2468' } }).expect(200))
          .body,
      );
      expect(approved.approvedBy?.fullName).toBeTruthy();
      expect(
        customerSchema.parse((await call('get', `customers/${buyer.id}`, boss).expect(200)).body)
          .balance,
      ).toBe('5850.00');

      // The manager may go over on their own.
      await openShift(manager).expect(200);
      await sale(manager, {
        customerId: buyer.id,
        lines: [{ variantId: blue, quantity: 1, discount: '0' }],
        payments: [{ method: 'CREDIT', amount: '950', reference: null }],
        expectedTotal: '950',
      }).expect(200);
    });
  });

  describe('aging', () => {
    it('splits what is owed by age, oldest settled first, with what is past the credit days', async () => {
      const buyer = await addCustomer(boss, '01711000006', { creditDays: 30 });
      const actor = await context.prisma.user.findFirstOrThrow({ where: { username: 'boss' } });
      const now = Date.now();
      // 100 owed 100 days ago, 200 owed 45 days ago, 300 today; then 150 paid.
      for (const [amount, daysAgo] of [
        [100, 100],
        [200, 45],
        [300, 0],
      ] as const) {
        await context.prisma.customerLedgerEntry.create({
          data: {
            customerId: buyer.id,
            kind: 'OPENING',
            amount,
            createdById: actor.id,
            createdAt: new Date(now - daysAgo * DAY),
          },
        });
      }
      await openShift(boss).expect(200);
      await call('post', `customers/${buyer.id}/payments`, boss)
        .send({
          idempotencyKey: randomUUID(),
          locationId: s1,
          method: 'CASH',
          amount: '150',
          reference: null,
          note: null,
        })
        .expect(200);
      const customer = customerSchema.parse(
        (await call('get', `customers/${buyer.id}`, boss).expect(200)).body,
      );
      // The 150 paid settles the 100 and 50 of the 200: 150 (45 days) and 300 (today) left.
      expect(customer.aging).toEqual({
        buckets: { current: '300.00', days31to60: '150.00', days61to90: '0.00', over90: '0.00' },
        overdue: '150.00',
        oldestDays: 45,
      });

      const page = agingPageSchema.parse(
        (await call('get', 'customers/aging?filter=overdue', cashier).expect(200)).body,
      );
      expect(page.items.map((row) => row.code)).toEqual([buyer.code]);
      expect(page.totals).toMatchObject({ balance: '450.00', overdue: '150.00' });
      const retailOnly = agingPageSchema.parse(
        (await call('get', 'customers/aging?kind=RETAIL', cashier).expect(200)).body,
      );
      expect(retailOnly.items).toHaveLength(0);
    });
  });
});
