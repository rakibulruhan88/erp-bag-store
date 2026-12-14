import {
  apiErrorSchema,
  customerLedgerPageSchema,
  customerPageSchema,
  customerPaymentSchema,
  customerSchema,
  daySummarySchema,
  PERMISSIONS,
  salePageSchema,
  saleSchema,
  shiftSchema,
  type Permission,
} from '@bag-erp/shared';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { InventoryService } from '../src/modules/inventory/inventory.service.js';
import { createLocation, signIn, signInWithMfa } from './support/actors.js';
import { createTestApp, createUser, resetDatabase, type TestApp } from './support/app.js';

const {
  SALE_CREATE,
  SALE_VIEW,
  STOCK_VIEW,
  CUSTOMER_VIEW,
  CUSTOMER_MANAGE,
  CREDIT_GIVE,
  CUSTOMER_COLLECT,
} = PERMISSIONS;
const SELLER: Permission[] = [
  SALE_CREATE,
  SALE_VIEW,
  STOCK_VIEW,
  CUSTOMER_VIEW,
  CUSTOMER_MANAGE,
  CREDIT_GIVE,
  CUSTOMER_COLLECT,
];

describe('Customers, credit and collection', () => {
  let context: TestApp;
  const http = () => request(context.app.getHttpServer());
  const reasonOf = (body: unknown) => apiErrorSchema.parse(body).reason;
  const call = (method: 'get' | 'post' | 'put', path: string, cookie: string) =>
    http()[method](`/api/v1/${path}`).set('Cookie', cookie);

  let s1: string;
  let s2: string;
  let black: string;
  let cashier: string;
  let noCredit: string;
  let accountant: string;

  const addCustomer = (cookie: string, body: object = {}) =>
    call('post', 'customers', cookie).send({
      name: 'Karim Traders',
      phone: '01712345678',
      address: null,
      note: null,
      kind: 'RETAIL',
      openingBalance: '0',
      ...body,
    });
  const openShift = async (cookie = cashier, locationId = s1) =>
    shiftSchema.parse(
      (await call('post', 'shifts', cookie).send({ locationId, openingCash: '1000' }).expect(200))
        .body,
    );
  /** One black at 1500, paid as given. */
  const sell = (cookie: string, payments: object[], body: object = {}) =>
    call('post', 'sales', cookie).send({
      idempotencyKey: randomUUID(),
      locationId: s1,
      lines: [{ variantId: black, quantity: 1, discount: '0' }],
      billDiscount: '0',
      payments,
      cashTendered: null,
      expectedTotal: '1500',
      note: null,
      ...body,
    });
  const collect = (cookie: string, customerId: string, body: object = {}) =>
    call('post', `customers/${customerId}/payments`, cookie).send({
      idempotencyKey: randomUUID(),
      locationId: s1,
      method: 'CASH',
      amount: '500',
      reference: null,
      note: null,
      ...body,
    });
  const balanceOf = async (customerId: string) =>
    customerSchema.parse((await call('get', `customers/${customerId}`, cashier).expect(200)).body)
      .balance;

  beforeAll(async () => {
    context = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(context.prisma);
    s1 = (await createLocation(context.prisma, 'S1')).id;
    s2 = (await createLocation(context.prisma, 'S2')).id;
    const category = await context.prisma.category.create({ data: { name: 'Backpack' } });
    const product = await context.prisma.product.create({
      data: {
        code: 'P00001',
        name: 'School Bag',
        categoryId: category.id,
        variants: { create: [{ position: 1, sku: 'P00001-01', retailPrice: 1500 }] },
      },
      include: { variants: true },
    });
    black = product.variants[0]?.id ?? '';
    await context.app.get(InventoryService).post(context.prisma, {
      kind: 'OPENING',
      lines: [{ locationId: s1, variantId: black, quantity: 10, unitCost: null }],
      actorId: null,
    });
    await createUser(context.prisma, { username: 'cashier', permissions: SELLER, locationId: s1 });
    cashier = await signIn(context.app, 'cashier');
    await createUser(context.prisma, {
      username: 'nocredit',
      permissions: SELLER.filter((permission) => permission !== CREDIT_GIVE),
      locationId: s1,
    });
    noCredit = await signIn(context.app, 'nocredit');
    await createUser(context.prisma, {
      username: 'accountant',
      permissions: [CUSTOMER_VIEW, CUSTOMER_COLLECT],
      locationId: null,
    });
    accountant = await signInWithMfa(context.app, 'accountant');
  });

  afterAll(async () => {
    await context.app.close();
  });

  describe('a customer', () => {
    it('keeps the phone number encrypted and finds it by number, last digits or name', async () => {
      const created = customerSchema.parse(
        (await addCustomer(cashier, { phone: '+880 1712-345678' }).expect(200)).body,
      );
      expect(created).toMatchObject({
        code: 'CUS-00001',
        phone: '01712345678',
        balance: '0.00',
      });
      const row = await context.prisma.customer.findUniqueOrThrow({ where: { id: created.id } });
      expect(row.phoneEncrypted).not.toContain('12345678');
      expect(row.phoneHash).not.toContain('12345678');

      for (const search of ['017 1234 5678', '5678', 'karim', 'CUS-00001']) {
        const page = customerPageSchema.parse(
          (await call('get', 'customers', cashier).query({ search }).expect(200)).body,
        );
        expect(
          page.items.map((item) => item.id),
          search,
        ).toEqual([created.id]);
      }
      const none = customerPageSchema.parse(
        (await call('get', 'customers', cashier).query({ search: '01799999999' }).expect(200)).body,
      );
      expect(none.items).toHaveLength(0);
    });

    it('refuses a number another customer has, and a number that is not a mobile', async () => {
      await addCustomer(cashier).expect(200);
      const taken = await addCustomer(cashier, { name: 'Someone else' }).expect(409);
      expect(reasonOf(taken.body)).toBe('CUSTOMER_PHONE_TAKEN');
      await addCustomer(cashier, { phone: '12345' }).expect(400);
    });

    it('starts with what they owed on paper only for someone who may give credit', async () => {
      const refused = await addCustomer(noCredit, { openingBalance: '2500' }).expect(403);
      expect(reasonOf(refused.body)).toBe('CREDIT_NOT_ALLOWED');
      const created = customerSchema.parse(
        (await addCustomer(cashier, { openingBalance: '2500' }).expect(200)).body,
      );
      expect(created.balance).toBe('2500.00');
      const ledger = customerLedgerPageSchema.parse(
        (await call('get', `customers/${created.id}/ledger`, cashier).expect(200)).body,
      );
      expect(ledger.items).toMatchObject([
        { kind: 'OPENING', amount: '2500.00', balanceAfter: '2500.00' },
      ]);
    });

    it('is not seen or changed without the right', async () => {
      await createUser(context.prisma, {
        username: 'seller',
        permissions: [SALE_CREATE, SALE_VIEW],
        locationId: s1,
      });
      const seller = await signIn(context.app, 'seller');
      await call('get', 'customers', seller).expect(403);
      await addCustomer(seller).expect(403);
      const created = customerSchema.parse((await addCustomer(cashier).expect(200)).body);
      await call('put', `customers/${created.id}`, accountant)
        .send({
          name: 'X',
          phone: '01712345678',
          address: null,
          note: null,
          kind: 'RETAIL',
          isActive: true,
        })
        .expect(403);
    });
  });

  describe('selling on credit', () => {
    it('adds the credit part to what the customer owes, and lists the sale under them', async () => {
      const customer = customerSchema.parse((await addCustomer(cashier).expect(200)).body);
      await openShift();
      const sale = saleSchema.parse(
        (
          await sell(
            cashier,
            [
              { method: 'CASH', amount: '500', reference: null },
              { method: 'CREDIT', amount: '1000', reference: null },
            ],
            { customerId: customer.id },
          ).expect(200)
        ).body,
      );
      expect(sale.customer).toMatchObject({ id: customer.id, code: 'CUS-00001' });
      expect(sale.customerDue).toEqual({ before: '0.00', thisBill: '1000.00', after: '1000.00' });
      expect(await balanceOf(customer.id)).toBe('1000.00');


      const ledger = customerLedgerPageSchema.parse(
        (await call('get', `customers/${customer.id}/ledger`, cashier).expect(200)).body,
      );
      expect(ledger.items).toMatchObject([
        { kind: 'SALE', amount: '1000.00', balanceAfter: '1000.00', sale: { id: sale.id } },
      ]);
      const purchases = salePageSchema.parse(
        (await call('get', 'sales', cashier).query({ customerId: customer.id }).expect(200)).body,
      );
      expect(purchases.items.map((item) => item.id)).toEqual([sale.id]);

      // The next bill shows what was owed before it, and keeps showing it.
      const next = saleSchema.parse(
        (
          await sell(cashier, [{ method: 'CREDIT', amount: '1500', reference: null }], {
            customerId: customer.id,
          }).expect(200)
        ).body,
      );
      expect(next.customerDue).toEqual({
        before: '1000.00',
        thisBill: '1500.00',
        after: '2500.00',
      });
      await collect(cashier, customer.id, { amount: '2500' }).expect(200);
      const reread = saleSchema.parse(
        (await call('get', `sales/${next.id}`, cashier).expect(200)).body,
      );
      expect(reread.customerDue).toEqual(next.customerDue);
      const cashOnly = saleSchema.parse(
        (
          await sell(cashier, [{ method: 'CASH', amount: '1500', reference: null }], {
            customerId: customer.id,
          }).expect(200)
        ).body,
      );
      expect(cashOnly.customerDue).toEqual({ before: '0.00', thisBill: '0.00', after: '0.00' });
      const walkIn = saleSchema.parse(
        (await sell(cashier, [{ method: 'CASH', amount: '1500', reference: null }]).expect(200))
          .body,
      );
      expect(walkIn.customerDue).toBeNull();
    });

    it('needs a customer, the right to give credit, and an active customer', async () => {
      const customer = customerSchema.parse((await addCustomer(cashier).expect(200)).body);
      await openShift();
      await openShift(noCredit);
      const credit = [{ method: 'CREDIT', amount: '1500', reference: null }];

      await sell(cashier, credit).expect(400);
      const refused = await sell(noCredit, credit, { customerId: customer.id }).expect(403);
      expect(reasonOf(refused.body)).toBe('CREDIT_NOT_ALLOWED');

      await call('put', `customers/${customer.id}`, cashier)
        .send({
          name: customer.name,
          phone: customer.phone,
          address: null,
          note: null,
          kind: 'RETAIL',
          isActive: false,
        })
        .expect(200);
      const off = await sell(cashier, credit, { customerId: customer.id }).expect(409);
      expect(reasonOf(off.body)).toBe('CUSTOMER_INACTIVE');
      expect(await balanceOf(customer.id)).toBe('0.00');
      // Nothing left the shelf for the refused sales.
      const level = await context.prisma.stockLevel.findUniqueOrThrow({
        where: { locationId_variantId: { locationId: s1, variantId: black } },
      });
      expect(level.qtyOnHand).toBe(10);
    });
  });

  describe('collecting what is owed', () => {
    it('takes cash into the open drawer, and the shift expects it', async () => {
      const customer = customerSchema.parse(
        (await addCustomer(cashier, { openingBalance: '2000' }).expect(200)).body,
      );
      const shift = await openShift();
      const paid = customerPaymentSchema.parse(
        (await collect(cashier, customer.id, { amount: '750' }).expect(200)).body,
      );
      expect(paid).toMatchObject({
        number: 'CPY-00001',
        method: 'CASH',
        amount: '750.00',
        balanceBefore: '2000.00',
        balanceAfter: '1250.00',
      });
      expect(await balanceOf(customer.id)).toBe('1250.00');
      const closed = shiftSchema.parse(
        (
          await call('post', `shifts/${shift.id}/close`, cashier)
            .send({ countedCash: '1750', note: null })
            .expect(200)
        ).body,
      );
      expect(closed).toMatchObject({
        collected: '750.00',
        expectedCash: '1750.00',
        difference: '0.00',
      });
    });

    it('needs an open shift for cash, but not for bKash', async () => {
      const customer = customerSchema.parse(
        (await addCustomer(cashier, { openingBalance: '2000' }).expect(200)).body,
      );
      const noShift = await collect(cashier, customer.id).expect(409);
      expect(reasonOf(noShift.body)).toBe('NO_OPEN_SHIFT');
      await collect(accountant, customer.id, { method: 'BKASH', reference: 'TX9' }).expect(200);
      expect(await balanceOf(customer.id)).toBe('1500.00');
    });

    it('never takes more than is owed, even with two payments at once', async () => {
      const customer = customerSchema.parse(
        (await addCustomer(cashier, { openingBalance: '1000' }).expect(200)).body,
      );
      const over = await collect(accountant, customer.id, {
        method: 'BANK',
        amount: '1000.01',
      }).expect(409);
      expect(reasonOf(over.body)).toBe('OVERPAYMENT');

      const results = await Promise.all(
        [1, 2].map(() => collect(accountant, customer.id, { method: 'BANK', amount: '700' })),
      );
      expect(results.map((result) => result.status).sort((a, b) => a - b)).toEqual([200, 409]);
      expect(await balanceOf(customer.id)).toBe('300.00');
    });

    it('is recorded once when the same request comes twice', async () => {
      const customer = customerSchema.parse(
        (await addCustomer(cashier, { openingBalance: '1000' }).expect(200)).body,
      );
      const key = randomUUID();
      const body = { idempotencyKey: key, method: 'NAGAD' };
      const [first, second] = await Promise.all([
        collect(accountant, customer.id, body),
        collect(accountant, customer.id, body),
      ]);
      expect(first.status).toBe(200);
      expect(second.status).toBe(200);
      expect(first.body.id).toBe(second.body.id);
      expect(await balanceOf(customer.id)).toBe('500.00');
    });

    it('is taken only at a store where the person may collect', async () => {
      const customer = customerSchema.parse(
        (await addCustomer(cashier, { openingBalance: '1000' }).expect(200)).body,
      );
      await collect(cashier, customer.id, { method: 'BKASH', locationId: s2 }).expect(403);
    });

    it('shows in the day summary apart from sales', async () => {
      const customer = customerSchema.parse(
        (await addCustomer(cashier, { openingBalance: '1000' }).expect(200)).body,
      );
      await openShift();
      await collect(cashier, customer.id, { amount: '400' }).expect(200);
      await sell(cashier, [{ method: 'CREDIT', amount: '1500', reference: null }], {
        customerId: customer.id,
      }).expect(200);
      const today = new Date(Date.now() + 6 * 60 * 60_000).toISOString().slice(0, 10);
      const day = daySummarySchema.parse(
        (await call('get', 'sales/day', cashier).query({ date: today }).expect(200)).body,
      );
      expect(day.totals.byMethod).toEqual([{ method: 'CREDIT', amount: '1500.00' }]);
      expect(day.totals.collected).toEqual([{ method: 'CASH', amount: '400.00' }]);
    });
  });

  it('lists who owes most first, with the total owed', async () => {
    const small = customerSchema.parse(
      (await addCustomer(cashier, { name: 'A Small', openingBalance: '100' }).expect(200)).body,
    );
    const big = customerSchema.parse(
      (
        await addCustomer(cashier, {
          name: 'B Big',
          phone: '01812345678',
          openingBalance: '900',
        }).expect(200)
      ).body,
    );
    await addCustomer(cashier, { name: 'C None', phone: '01912345678' }).expect(200);
    const owing = customerPageSchema.parse(
      (await call('get', 'customers', cashier).query({ filter: 'owing' }).expect(200)).body,
    );
    expect(owing.items.map((item) => item.id)).toEqual([big.id, small.id]);
    expect(owing.owedTotal).toBe('1000.00');
  });

  it('keeps the ledger and payments unchangeable in the database', async () => {
    const customer = customerSchema.parse(
      (await addCustomer(cashier, { openingBalance: '1000' }).expect(200)).body,
    );
    await expect(
      context.prisma.customerLedgerEntry.updateMany({
        where: { customerId: customer.id },
        data: { amount: 1 },
      }),
    ).rejects.toThrow();
    await expect(
      context.prisma.customerLedgerEntry.deleteMany({ where: { customerId: customer.id } }),
    ).rejects.toThrow();
  });
});
