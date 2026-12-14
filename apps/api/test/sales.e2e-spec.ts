import {
  apiErrorSchema,
  daySummarySchema,
  PERMISSIONS,
  promotionSchema,
  variantSchema,
  posContextSchema,
  salePageSchema,
  saleSchema,
  shiftSchema,
  type Permission,
} from '@bag-erp/shared';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { InventoryService } from '../src/modules/inventory/inventory.service.js';
import { createLocation, ownerSession, signIn, signInWithMfa } from './support/actors.js';
import {
  createTestApp,
  createUser,
  resetDatabase,
  TEST_PASSWORD,
  type TestApp,
} from './support/app.js';

const { SALE_CREATE, SALE_VIEW, DISCOUNT_GIVE, STOCK_VIEW, COST_VIEW } = PERMISSIONS;
const SELLER: Permission[] = [SALE_CREATE, SALE_VIEW, STOCK_VIEW, DISCOUNT_GIVE];

describe('Sales at the counter', () => {
  let context: TestApp;
  const http = () => request(context.app.getHttpServer());
  const reasonOf = (body: unknown) => apiErrorSchema.parse(body).reason;

  let s1: string;
  let s2: string;
  let black: string;
  let blue: string;
  let cashier: string;
  let otherStore: string;
  let boss: string;

  const call = (method: 'get' | 'post' | 'put', path: string, cookie: string) =>
    http()[method](`/api/v1/${path}`).set('Cookie', cookie);
  const stockAt = async (variantId: string, locationId = s1) =>
    (
      await context.prisma.stockLevel.findUnique({
        where: { locationId_variantId: { locationId, variantId } },
      })
    )?.qtyOnHand ?? 0;
  const openShift = async (cookie = cashier, openingCash = '1000') =>
    shiftSchema.parse(
      (await call('post', 'shifts', cookie).send({ locationId: s1, openingCash }).expect(200)).body,
    );
  /** One black at 1500 by default, paid in cash exactly. */
  const sell = (cookie: string, body: object = {}) =>
    call('post', 'sales', cookie).send({
      idempotencyKey: randomUUID(),
      locationId: s1,
      lines: [{ variantId: black, quantity: 1, discount: '0' }],
      billDiscount: '0',
      payments: [{ method: 'CASH', amount: '1500', reference: null }],
      cashTendered: null,
      expectedTotal: '1500',
      note: null,
      ...body,
    });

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
    await context.prisma.productVariant.update({ where: { id: black }, data: { avgCost: 900 } });
    const inventory = context.app.get(InventoryService);
    await context.prisma.$transaction((tx) =>
      inventory.post(tx, {
        kind: 'OPENING',
        lines: [
          { locationId: s1, variantId: black, quantity: 5, unitCost: null },
          { locationId: s1, variantId: blue, quantity: 2, unitCost: null },
        ],
        actorId: null,
      }),
    );
    await createUser(context.prisma, {
      username: 'cashier',
      permissions: SELLER,
      locationId: s1,
      roleKey: 'cashier',
    });
    await context.prisma.role.update({
      where: { key: 'cashier' },
      data: { maxDiscountPercent: 5, maxDiscountAmount: 200 },
    });
    cashier = await signIn(context.app, 'cashier');
    await createUser(context.prisma, { username: 'other', permissions: SELLER, locationId: s2 });
    otherStore = await signIn(context.app, 'other');
    await createUser(context.prisma, {
      username: 'boss',
      permissions: [...SELLER, COST_VIEW],
      locationId: null,
    });
    boss = await signInWithMfa(context.app, 'boss');
  });

  afterAll(async () => {
    await context.app.close();
  });

  describe('shifts', () => {
    it('opens one shift per person, counts the drawer, and closes with the difference', async () => {
      const shift = await openShift();
      expect(shift).toMatchObject({ status: 'OPEN', number: 'SH-00001', openingCash: '1000.00' });
      const again = await call('post', 'shifts', cashier)
        .send({ locationId: s1, openingCash: '0' })
        .expect(409);
      expect(reasonOf(again.body)).toBe('SHIFT_ALREADY_OPEN');

      await sell(cashier, {
        payments: [{ method: 'CASH', amount: '1500', reference: null }],
        cashTendered: '2000',
      }).expect(200);
      await sell(cashier, {
        lines: [{ variantId: blue, quantity: 1, discount: '0' }],
        expectedTotal: '950',
        payments: [{ method: 'BKASH', amount: '950', reference: 'TX81' }],
      }).expect(200);
      await call('post', `shifts/${shift.id}/cash`, cashier)
        .send({ kind: 'OUT', amount: '300', reason: 'Tea and snacks' })
        .expect(200);
      const tooMuch = await call('post', `shifts/${shift.id}/cash`, cashier)
        .send({ kind: 'OUT', amount: '99999', reason: 'Bank deposit' })
        .expect(409);
      expect(reasonOf(tooMuch.body)).toBe('NOT_ENOUGH_CASH');
      // Says how much the drawer should hold: 1000 + 1500 − 300.
      expect(apiErrorSchema.parse(tooMuch.body).details).toEqual(['2200.00']);

      const closed = shiftSchema.parse(
        (
          await call('post', `shifts/${shift.id}/close`, cashier)
            .send({ countedCash: '2150', note: null })
            .expect(200)
        ).body,
      );
      // 1000 + 1500 cash − 300 out = 2200 expected; 2150 counted.
      expect(closed).toMatchObject({
        status: 'CLOSED',
        expectedCash: '2200.00',
        countedCash: '2150.00',
        difference: '-50.00',
        cashOut: '300.00',
      });
      expect(closed.sales).toMatchObject({ count: 2, total: '2450.00' });
      expect(closed.sales.byMethod).toEqual([
        { method: 'CASH', amount: '1500.00' },
        { method: 'BKASH', amount: '950.00' },
      ]);
      await sell(cashier).expect(409);
    });

    it('is opened only at a store where the person sells', async () => {
      await call('post', 'shifts', otherStore)
        .send({ locationId: s1, openingCash: '0' })
        .expect(403);
    });
  });

  describe('a sale', () => {
    it('needs an open shift', async () => {
      const response = await sell(cashier).expect(409);
      expect(reasonOf(response.body)).toBe('NO_OPEN_SHIFT');
    });

    it('takes the price from the catalogue, the goods from stock, and gives change', async () => {
      await openShift();
      const sale = saleSchema.parse(
        (
          await sell(cashier, {
            lines: [
              { variantId: black, quantity: 2, discount: '0' },
              { variantId: blue, quantity: 1, discount: '0' },
            ],
            billDiscount: '50',
            expectedTotal: '3900',
            payments: [
              { method: 'CASH', amount: '2000', reference: null },
              { method: 'CARD', amount: '1900', reference: '4421' },
            ],
            cashTendered: '2500',
          }).expect(200)
        ).body,
      );
      expect(sale).toMatchObject({
        number: 'INV-00001',
        gross: '3950.00',
        billDiscount: '50.00',
        total: '3900.00',
        change: '500.00',
        units: 3,
      });
      expect(sale.lines).toHaveLength(2);
      expect(sale).not.toHaveProperty('profit');
      expect(await stockAt(black)).toBe(3);
      expect(await stockAt(blue)).toBe(1);

      const asBoss = saleSchema.parse(
        (await call('get', `sales/${sale.id}`, boss).expect(200)).body,
      );
      // Blue has no cost yet, so profit is unknown.
      expect(asBoss.profit).toBeNull();
      expect(asBoss.lines[0]?.unitCost).toBe('900.0000');
    });

    it('is recorded once when the same request comes twice', async () => {
      await openShift();
      const key = randomUUID();
      const [first, second] = await Promise.all([
        sell(cashier, { idempotencyKey: key }),
        sell(cashier, { idempotencyKey: key }),
      ]);
      expect([first.status, second.status]).toEqual([200, 200]);
      expect(saleSchema.parse(first.body).id).toBe(saleSchema.parse(second.body).id);
      const third = await sell(cashier, { idempotencyKey: key }).expect(200);
      expect(saleSchema.parse(third.body).id).toBe(saleSchema.parse(first.body).id);
      expect(await context.prisma.sale.count()).toBe(1);
      expect(await stockAt(black)).toBe(4);
    });

    it('refuses a total that no longer matches the prices', async () => {
      await openShift();
      const response = await sell(cashier, {
        expectedTotal: '1400',
        payments: [{ method: 'CASH', amount: '1400', reference: null }],
      }).expect(409);
      expect(reasonOf(response.body)).toBe('PRICE_CHANGED');
      expect(apiErrorSchema.parse(response.body).details).toEqual(['1500.00']);
    });

    it('needs payments that add up to the total, and enough cash handed over', async () => {
      await openShift();
      const short = await sell(cashier, {
        payments: [{ method: 'CASH', amount: '1000', reference: null }],
      }).expect(400);
      expect(reasonOf(short.body)).toBe('PAYMENT_MISMATCH');
      const tendered = await sell(cashier, { cashTendered: '1000' }).expect(400);
      expect(reasonOf(tendered.body)).toBe('CASH_SHORT');
    });

    it('holds the discount to the role limit, both share and amount', async () => {
      await openShift();
      // 5% of 1500 is 75.
      await sell(cashier, {
        billDiscount: '75',
        expectedTotal: '1425',
        payments: [{ method: 'CASH', amount: '1425', reference: null }],
      }).expect(200);
      const over = await sell(cashier, {
        billDiscount: '76',
        expectedTotal: '1424',
        payments: [{ method: 'CASH', amount: '1424', reference: null }],
      }).expect(403);
      expect(reasonOf(over.body)).toBe('DISCOUNT_OVER_LIMIT');
      // 5 blacks: 5% is 375, but the amount limit is 200.
      const amount = await sell(cashier, {
        lines: [{ variantId: black, quantity: 4, discount: '201' }],
        expectedTotal: '5799',
        payments: [{ method: 'CASH', amount: '5799', reference: null }],
      }).expect(403);
      expect(reasonOf(amount.body)).toBe('DISCOUNT_OVER_LIMIT');
    });

    it('allows no discount without the right', async () => {
      await createUser(context.prisma, {
        username: 'plain',
        permissions: [SALE_CREATE, SALE_VIEW],
        locationId: s1,
      });
      const plain = await signIn(context.app, 'plain');
      await openShift(plain);
      const response = await sell(plain, {
        billDiscount: '1',
        expectedTotal: '1499',
        payments: [{ method: 'CASH', amount: '1499', reference: null }],
      }).expect(403);
      expect(reasonOf(response.body)).toBe('DISCOUNT_NOT_ALLOWED');
    });

    it('cannot sell what the store does not have', async () => {
      await openShift();
      const response = await sell(cashier, {
        lines: [{ variantId: blue, quantity: 3, discount: '0' }],
        expectedTotal: '2850',
        payments: [{ method: 'CASH', amount: '2850', reference: null }],
      }).expect(409);
      expect(reasonOf(response.body)).toBe('INSUFFICIENT_STOCK');
      expect(await context.prisma.sale.count()).toBe(0);
    });

    it('is seen by its store and its seller only', async () => {
      await openShift();
      const sale = saleSchema.parse((await sell(cashier).expect(200)).body);
      await call('get', `sales/${sale.id}`, otherStore).expect(404);
      const page = salePageSchema.parse((await call('get', 'sales', otherStore).expect(200)).body);
      expect(page.meta.totalItems).toBe(0);
      const mine = salePageSchema.parse(
        (await call('get', 'sales?search=inv-0000', cashier).expect(200)).body,
      );
      expect(mine.items.map((item) => item.number)).toEqual(['INV-00001']);
    });

    it('cannot be changed afterwards in the database', async () => {
      await openShift();
      const sale = saleSchema.parse((await sell(cashier).expect(200)).body);
      await expect(
        context.prisma.salePayment.updateMany({ where: { saleId: sale.id }, data: { amount: 1 } }),
      ).rejects.toThrow();
    });
  });

  describe('a manager approving a bigger discount', () => {
    const overLimit = (approval: object | null) =>
      sell(cashier, {
        billDiscount: '300',
        expectedTotal: '1200',
        payments: [{ method: 'CASH', amount: '1200', reference: null }],
        approval,
      });
    const setPin = (cookie: string, pin: string, password = TEST_PASSWORD) =>
      call('put', 'me/approval-pin', cookie).send({ pin, password });

    beforeEach(async () => {
      await openShift();
    });

    it('lets a manager with a PIN approve it at the counter', async () => {
      await setPin(boss, '4321', 'not the password').expect(403);
      await setPin(boss, '4321').expect(204);
      const status = await call('get', 'me/approval-pin', boss).expect(200);
      expect(status.body).toEqual({ isSet: true });

      const sale = saleSchema.parse(
        (await overLimit({ username: 'boss', pin: '4321' }).expect(200)).body,
      );
      expect(sale.approvedBy?.fullName).toBe('Test boss');
      expect(sale.total).toBe('1200.00');
    });

    it('refuses a wrong PIN, and locks the PIN after five', async () => {
      await setPin(boss, '4321').expect(204);
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const wrong = await overLimit({ username: 'boss', pin: '0000' }).expect(403);
        expect(reasonOf(wrong.body)).toBe('APPROVAL_INVALID');
      }
      const locked = await overLimit({ username: 'boss', pin: '4321' }).expect(429);
      expect(reasonOf(locked.body)).toBe('APPROVAL_LOCKED');
      expect(await context.prisma.sale.count()).toBe(0);
    });

    it('tells the counter when the manager has not set a PIN yet', async () => {
      const none = await overLimit({ username: 'boss', pin: '4321' }).expect(403);
      expect(reasonOf(none.body)).toBe('APPROVAL_NO_PIN');
      // An unknown name still reads as a plain mismatch.
      const unknown = await overLimit({ username: 'nobody', pin: '4321' }).expect(403);
      expect(reasonOf(unknown.body)).toBe('APPROVAL_INVALID');
    });

    it('lets the owner void a sale they made themselves, marked in the audit log', async () => {
      const owner = await ownerSession(context.app, context.prisma);
      await openShift(owner);
      const sale = saleSchema.parse((await sell(owner).expect(200)).body);
      await call('post', `sales/${sale.id}/void`, owner).send({ reason: 'Wrong item' }).expect(200);
      const entry = await context.prisma.auditLog.findFirstOrThrow({
        where: { action: 'sale.void', entityId: sale.id },
      });
      expect(entry.after).toMatchObject({ selfApproved: true });
    });

    it('is not given by the seller, or by someone with too small a limit', async () => {
      await setPin(cashier, '1111').expect(204);
      const own = await overLimit({ username: 'cashier', pin: '1111' }).expect(403);
      expect(reasonOf(own.body)).toBe('CANNOT_DECIDE_OWN');

      await createUser(context.prisma, {
        username: 'junior',
        permissions: SELLER,
        locationId: s1,
        roleKey: 'cashier',
      });
      const junior = await signIn(context.app, 'junior');
      await setPin(junior, '2222').expect(204);
      const small = await overLimit({ username: 'junior', pin: '2222' }).expect(403);
      expect(reasonOf(small.body)).toBe('APPROVER_LIMIT');
    });
  });

  describe('promotions and lowest prices', () => {
    const today = () => new Date(Date.now() + 6 * 3_600_000).toISOString().slice(0, 10);
    let marketer: string;

    beforeEach(async () => {
      await createUser(context.prisma, {
        username: 'marketer',
        permissions: [
          PERMISSIONS.PROMOTION_MANAGE,
          PERMISSIONS.CATALOG_VIEW,
          PERMISSIONS.PRICE_UPDATE,
        ],
        locationId: null,
      });
      marketer = await signIn(context.app, 'marketer');
      await openShift();
    });

    const promote = (body: object) =>
      call('post', 'promotions', marketer).send({
        name: 'Eid offer',
        percent: '10',
        startsOn: today(),
        endsOn: today(),
        productId: null,
        categoryId: null,
        locationId: null,
        ...body,
      });

    it('takes a running promotion off, apart from the seller discount and its limit', async () => {
      const category = await context.prisma.category.findFirstOrThrow({
        where: { name: 'Backpack' },
      });
      const promotion = promotionSchema.parse(
        (await promote({ categoryId: category.id }).expect(200)).body,
      );
      expect(promotion.state).toBe('running');
      const pos = posContextSchema.parse(
        (await call('get', 'pos/context', cashier).expect(200)).body,
      );
      expect(pos.promotions.map((entry) => entry.id)).toEqual([promotion.id]);

      // 1500 less 10% is 1350; 5% of 1350 is 67.50, within the cashier's limit.
      const sale = saleSchema.parse(
        (
          await sell(cashier, {
            billDiscount: '67.50',
            expectedTotal: '1282.50',
            payments: [{ method: 'CASH', amount: '1282.50', reference: null }],
          }).expect(200)
        ).body,
      );
      expect(sale).toMatchObject({
        promoDiscount: '150.00',
        billDiscount: '67.50',
        total: '1282.50',
      });
      expect(sale.lines[0]).toMatchObject({ promoDiscount: '150.00', promotion: 'Eid offer' });

      const over = await sell(cashier, {
        billDiscount: '67.51',
        expectedTotal: '1282.49',
        payments: [{ method: 'CASH', amount: '1282.49', reference: null }],
      }).expect(403);
      expect(reasonOf(over.body)).toBe('DISCOUNT_OVER_LIMIT');
    });

    it('stops at once when ended, and is never started in the past', async () => {
      const promotion = promotionSchema.parse((await promote({}).expect(200)).body);
      await call('post', `promotions/${promotion.id}/end`, marketer).expect(200);
      await sell(cashier).expect(200);
      const past = await promote({ startsOn: '2020-01-01', endsOn: '2020-01-02' }).expect(400);
      expect(reasonOf(past.body)).toBe('PROMOTION_IN_PAST');
      await promote({}).expect(200);
      await call('post', 'promotions', cashier).send({}).expect(403);
    });

    it("needs a manager to sell below an item's lowest price", async () => {
      const set = await call('put', `catalog/variants/${black}/min-price`, marketer)
        .send({ minPrice: '1450', reason: null })
        .expect(200);
      expect(variantSchema.parse(set.body).minPrice).toBe('1450.00');
      await call('put', `catalog/variants/${black}/min-price`, marketer)
        .send({ minPrice: '1600', reason: null })
        .expect(400);
      const history = await context.prisma.priceHistory.findMany({
        where: { variantId: black, kind: 'MINIMUM' },
      });
      expect(history).toHaveLength(1);

      // 60 off is within the cashier's 5%, but leaves 1440, under the floor of 1450.
      const below = await sell(cashier, {
        billDiscount: '60',
        expectedTotal: '1440',
        payments: [{ method: 'CASH', amount: '1440', reference: null }],
      }).expect(403);
      expect(reasonOf(below.body)).toBe('BELOW_MIN_PRICE');
      expect(apiErrorSchema.parse(below.body).details).toEqual(['P00001-01']);

      await call('put', 'me/approval-pin', boss)
        .send({ pin: '4321', password: TEST_PASSWORD })
        .expect(204);
      const approved = saleSchema.parse(
        (
          await sell(cashier, {
            billDiscount: '60',
            expectedTotal: '1440',
            payments: [{ method: 'CASH', amount: '1440', reference: null }],
            approval: { username: 'boss', pin: '4321' },
          }).expect(200)
        ).body,
      );
      expect(approved.approvedBy?.fullName).toBe('Test boss');
    });
  });

  it('sums up a day, marking a drawer off by more than the alert', async () => {
    await context.prisma.setting.create({
      data: { key: 'sales.rules', value: { receiptFooter: '', cashAlert: '20' } },
    });
    const shift = await openShift();
    await sell(cashier, {
      billDiscount: '50',
      expectedTotal: '1450',
      payments: [{ method: 'CASH', amount: '1450', reference: null }],
    }).expect(200);
    await call('post', `shifts/${shift.id}/close`, cashier)
      .send({ countedCash: '2400', note: null })
      .expect(200);
    const today = new Date(Date.now() + 6 * 3_600_000).toISOString().slice(0, 10);
    const day = daySummarySchema.parse(
      (await call('get', `sales/day?date=${today}`, boss).expect(200)).body,
    );
    expect(day.totals).toMatchObject({
      count: 1,
      total: '1450.00',
      discount: '50.00',
      profit: '550.00',
    });
    const store = day.stores.find((entry) => entry.location.id === s1);
    expect(store?.shifts[0]).toMatchObject({
      expectedCash: '2450.00',
      countedCash: '2400.00',
      difference: '-50.00',
      flagged: true,
    });
    const asCashier = daySummarySchema.parse(
      (await call('get', `sales/day?date=${today}`, cashier).expect(200)).body,
    );
    expect(asCashier.totals).not.toHaveProperty('profit');
    expect(asCashier.stores.map((entry) => entry.location.id)).toEqual([s1]);
  });

  it('tells the counter screen its store, shift and discount limit', async () => {
    const before = posContextSchema.parse(
      (await call('get', 'pos/context', cashier).expect(200)).body,
    );
    expect(before).toMatchObject({
      store: { id: s1 },
      shift: null,
      discount: { allowed: true, percent: '5.00', amount: '200.00' },
    });
    await openShift();
    const after = posContextSchema.parse(
      (await call('get', 'pos/context', cashier).expect(200)).body,
    );
    expect(after.shift?.number).toBe('SH-00001');
    const owner = posContextSchema.parse((await call('get', 'pos/context', boss).expect(200)).body);
    expect(owner.stores).toHaveLength(2);
  });
});
