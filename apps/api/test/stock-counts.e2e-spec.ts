import {
  adjustmentSchema,
  apiErrorSchema,
  PERMISSIONS,
  productStockSchema,
  stockCountLineSchema,
  stockCountPageSchema,
  stockCountSchema,
  type Permission,
} from '@bag-erp/shared';
import request from 'supertest';
import { createLocation, signIn, signInWithMfa } from './support/actors.js';
import { createTestApp, createUser, resetDatabase, type TestApp } from './support/app.js';

const { STOCK_VIEW, STOCK_ADJUST, STOCK_APPROVE, STOCK_OPENING } = PERMISSIONS;

describe('Stock counts', () => {
  let context: TestApp;
  const http = () => request(context.app.getHttpServer());
  const reasonOf = (body: unknown) => apiErrorSchema.parse(body).reason;

  let s1: string;
  let s2: string;
  let productId: string;
  let black: string;
  let blue: string;
  let red: string;
  let headOffice: string;
  let counter1: string;
  let manager2: string;
  let cashier: string;

  const user = async (
    username: string,
    permissions: Permission[],
    locationId: string | null,
    mfa = false,
  ) => {
    await createUser(context.prisma, { username, permissions, locationId });
    return mfa ? signInWithMfa(context.app, username) : signIn(context.app, username);
  };

  const call = (method: 'get' | 'post' | 'put' | 'delete', path: string, cookie: string) =>
    http()[method](`/api/v1/inventory/${path}`).set('Cookie', cookie);

  const start = (cookie = counter1, locationId = s1) =>
    call('post', 'counts', cookie).send({ locationId, note: null });
  const scan = (countId: string, variantId: string, cookie = counter1, add = 1) =>
    call('post', `counts/${countId}/scan`, cookie).send({ variantId, add });
  const submit = (countId: string, zeroUncounted = false, cookie = counter1) =>
    call('post', `counts/${countId}/submit`, cookie).send({ zeroUncounted });
  const getCount = async (countId: string, cookie = counter1) =>
    stockCountSchema.parse((await call('get', `counts/${countId}`, cookie).expect(200)).body);
  const onHand = async (variantId: string, locationId = s1) => {
    const stock = productStockSchema.parse(
      (await call('get', `products/${productId}`, headOffice).expect(200)).body,
    );
    return (
      stock.variants.find((variant) => variant.variantId === variantId)?.quantities[locationId] ?? 0
    );
  };

  beforeAll(async () => {
    context = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(context.prisma);
    s1 = (await createLocation(context.prisma, 'S1')).id;
    s2 = (await createLocation(context.prisma, 'S2')).id;
    const category = await context.prisma.category.create({ data: { name: 'Backpack' } });
    const colours = await Promise.all(
      ['Black', 'Blue', 'Red'].map((name) =>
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
            retailPrice: 1500,
            colorId: colour.id,
          })),
        },
      },
      include: { variants: { orderBy: { position: 'asc' } } },
    });
    productId = product.id;
    [black, blue, red] = product.variants.map((variant) => variant.id) as [string, string, string];

    headOffice = await user(
      'headoffice',
      [STOCK_VIEW, STOCK_ADJUST, STOCK_APPROVE, STOCK_OPENING],
      null,
      true,
    );
    counter1 = await user('counter1', [STOCK_VIEW, STOCK_ADJUST], s1);
    manager2 = await user('manager2', [STOCK_VIEW, STOCK_ADJUST, STOCK_APPROVE], s2, true);
    cashier = await user('cashier', [STOCK_VIEW], s1);

    // S1 holds 10 black, 5 blue, 3 red.
    await call('post', 'opening', headOffice)
      .send({
        locationId: s1,
        note: null,
        lines: [
          { variantId: black, quantity: 10, unitCost: null },
          { variantId: blue, quantity: 5, unitCost: null },
          { variantId: red, quantity: 3, unitCost: null },
        ],
      })
      .expect(200);
  });

  afterAll(async () => {
    await context.app.close();
  });

  it('starts one open count per location', async () => {
    const first = stockCountSchema.parse((await start().expect(200)).body);
    expect(first).toMatchObject({ number: 'CNT-00001', status: 'OPEN', itemCount: 0 });
    expect(first.uncounted).toEqual({ lines: 3, units: 18 });

    const second = await start(headOffice).expect(409);
    expect(reasonOf(second.body)).toBe('COUNT_ALREADY_OPEN');
    expect(apiErrorSchema.parse(second.body).details).toEqual([first.id]);

    // Another location is free to count.
    await start(headOffice, s2).expect(200);
  });

  it('adds up scans, and keeps every one when they arrive together', async () => {
    const count = stockCountSchema.parse((await start().expect(200)).body);
    const line = stockCountLineSchema.parse((await scan(count.id, black).expect(200)).body);
    expect(line).toMatchObject({ countedQty: 1, expectedQty: 10, difference: -9 });

    await Promise.all(Array.from({ length: 20 }, () => scan(count.id, blue).expect(200)));
    const after = await getCount(count.id);
    expect(after.items.find((item) => item.variantId === blue)?.countedQty).toBe(20);
    expect(after.unitsCounted).toBe(21);
    expect(after.uncounted).toEqual({ lines: 1, units: 3 });
  });

  it('corrects and removes a line by hand', async () => {
    const count = stockCountSchema.parse((await start().expect(200)).body);
    await scan(count.id, black, counter1, 4).expect(200);
    const set = await call('put', `counts/${count.id}/items/${black}`, counter1)
      .send({ countedQty: 9 })
      .expect(200);
    expect(stockCountLineSchema.parse(set.body).countedQty).toBe(9);

    await call('delete', `counts/${count.id}/items/${black}`, counter1).expect(204);
    expect((await getCount(count.id)).items).toEqual([]);
  });

  it('turns differences into one adjustment request that someone else approves', async () => {
    const count = stockCountSchema.parse((await start().expect(200)).body);
    await scan(count.id, black, counter1, 8).expect(200); // 2 short
    await scan(count.id, blue, counter1, 5).expect(200); // right
    await scan(count.id, red, counter1, 4).expect(200); // 1 found

    const submitted = stockCountSchema.parse((await submit(count.id).expect(200)).body);
    expect(submitted.status).toBe('SUBMITTED');
    expect(submitted.uncounted).toBeNull();
    expect(submitted.adjustment).toMatchObject({ number: 'ADJ-00002', status: 'PENDING' });
    expect(submitted.items.find((item) => item.variantId === black)).toMatchObject({
      expectedQty: 10,
      difference: -2,
    });

    // Nothing moves until approval.
    expect(await onHand(black)).toBe(10);

    const adjustmentId = submitted.adjustment?.id ?? '';
    const adjustment = adjustmentSchema.parse(
      (await call('get', `adjustments/${adjustmentId}`, headOffice).expect(200)).body,
    );
    expect(adjustment.reason).toBe('COUNT_CORRECTION');
    expect(adjustment.stockCount).toEqual({ id: count.id, number: 'CNT-00001' });
    const changes = adjustment.items.map((item) => [item.variantId, item.quantity]);
    expect(changes).toHaveLength(2);
    expect(changes).toEqual(
      expect.arrayContaining([
        [black, -2],
        [red, 1],
      ]),
    );

    await call('post', `adjustments/${adjustmentId}/approve`, headOffice)
      .send({ note: null })
      .expect(200);
    expect(await onHand(black)).toBe(8);
    expect(await onHand(red)).toBe(4);
    expect(await onHand(blue)).toBe(5);
  });

  it('keeps the counter from approving their own count', async () => {
    const counterWithApproval = await user(
      'lead1',
      [STOCK_VIEW, STOCK_ADJUST, STOCK_APPROVE],
      s1,
      true,
    );
    const count = stockCountSchema.parse((await start(counterWithApproval).expect(200)).body);
    await scan(count.id, black, counterWithApproval, 9).expect(200);
    const submitted = stockCountSchema.parse(
      (await submit(count.id, false, counterWithApproval).expect(200)).body,
    );
    const refused = await call(
      'post',
      `adjustments/${submitted.adjustment?.id ?? ''}/approve`,
      counterWithApproval,
    )
      .send({ note: null })
      .expect(403);
    expect(reasonOf(refused.body)).toBe('CANNOT_DECIDE_OWN');
  });

  it('makes no request when everything matches', async () => {
    const count = stockCountSchema.parse((await start().expect(200)).body);
    await scan(count.id, black, counter1, 10).expect(200);
    const submitted = stockCountSchema.parse((await submit(count.id).expect(200)).body);
    expect(submitted.status).toBe('SUBMITTED');
    expect(submitted.adjustment).toBeNull();
  });

  it('can count what nobody scanned as none there', async () => {
    const count = stockCountSchema.parse((await start().expect(200)).body);
    await scan(count.id, black, counter1, 10).expect(200);
    const submitted = stockCountSchema.parse((await submit(count.id, true).expect(200)).body);
    expect(submitted.itemCount).toBe(3);
    const adjustment = adjustmentSchema.parse(
      (await call('get', `adjustments/${submitted.adjustment?.id ?? ''}`, headOffice).expect(200))
        .body,
    );
    const changes = adjustment.items.map((item) => [item.variantId, item.quantity]);
    expect(changes).toHaveLength(2);
    expect(changes).toEqual(
      expect.arrayContaining([
        [blue, -5],
        [red, -3],
      ]),
    );
  });

  it('refuses an empty submission and changes once submitted', async () => {
    const count = stockCountSchema.parse((await start().expect(200)).body);
    expect(reasonOf((await submit(count.id).expect(400)).body)).toBe('COUNT_EMPTY');

    await scan(count.id, black).expect(200);
    await submit(count.id).expect(200);
    expect(reasonOf((await scan(count.id, black).expect(409)).body)).toBe('COUNT_CLOSED');
    expect(reasonOf((await submit(count.id).expect(409)).body)).toBe('COUNT_CLOSED');
  });

  it('can be cancelled, freeing the location for a new count', async () => {
    const count = stockCountSchema.parse((await start().expect(200)).body);
    await scan(count.id, black).expect(200);
    const cancelled = stockCountSchema.parse(
      (await call('post', `counts/${count.id}/cancel`, counter1).expect(200)).body,
    );
    expect(cancelled).toMatchObject({ status: 'CANCELLED', canEdit: false });
    expect(await onHand(black)).toBe(10);
    await start().expect(200);
  });

  it('is changed only by those who may adjust stock there', async () => {
    const count = stockCountSchema.parse((await start().expect(200)).body);

    // A cashier sees it but cannot count.
    expect((await getCount(count.id, cashier)).canEdit).toBe(false);
    await scan(count.id, black, cashier).expect(403);
    await start(cashier).expect(403);

    // Another store's manager does not even see it.
    await call('get', `counts/${count.id}`, manager2).expect(404);
    await scan(count.id, black, manager2).expect(404);
    const list = stockCountPageSchema.parse(
      (await call('get', 'counts', manager2).expect(200)).body,
    );
    expect(list.items).toEqual([]);
  });

  it('lists counts with what was counted', async () => {
    const count = stockCountSchema.parse((await start().expect(200)).body);
    await scan(count.id, black, counter1, 3).expect(200);
    const list = stockCountPageSchema.parse(
      (await call('get', 'counts', headOffice).expect(200)).body,
    );
    expect(list.items).toHaveLength(1);
    expect(list.items[0]).toMatchObject({ itemCount: 1, unitsCounted: 3, status: 'OPEN' });
  });
});
