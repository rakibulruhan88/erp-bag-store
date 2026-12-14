import {
  adjustmentPageSchema,
  adjustmentSchema,
  apiErrorSchema,
  movementPageSchema,
  PERMISSIONS,
  productStockSchema,
  reconciliationSchema,
  stockLevelPageSchema,
  type Permission,
} from '@bag-erp/shared';
import request from 'supertest';
import { createLocation, ownerSession, signIn, signInWithMfa } from './support/actors.js';
import { createTestApp, createUser, resetDatabase, type TestApp } from './support/app.js';

const { STOCK_VIEW, STOCK_ADJUST, STOCK_APPROVE, STOCK_OPENING, COST_VIEW, SYSTEM_VIEW } =
  PERMISSIONS;

describe('Inventory', () => {
  let context: TestApp;
  const http = () => request(context.app.getHttpServer());
  const reasonOf = (body: unknown) => apiErrorSchema.parse(body).reason;

  let s1: string;
  let s2: string;
  let warehouse: string;
  let headOfficeLocation: string;
  let productId: string;
  let black: string;
  let blue: string;
  /** Sessions: head office does everything everywhere; the rest are tied to a store. */
  let headOffice: string;
  let manager1: string;
  let manager2: string;
  let keeper: string;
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

  const get = (path: string, cookie: string) =>
    http().get(`/api/v1/inventory/${path}`).set('Cookie', cookie);
  const post = (path: string, body: object, cookie: string) =>
    http().post(`/api/v1/inventory/${path}`).set('Cookie', cookie).send(body);

  const opening = (lines: object[], cookie = headOffice, locationId = s1) =>
    post('opening', { locationId, note: 'From the paper books', lines }, cookie);
  const requestAdjustment = (
    lines: object[],
    cookie = keeper,
    locationId = s1,
    reason = 'DAMAGED',
  ) => post('adjustments', { locationId, reason, note: null, lines }, cookie);

  const stockOf = async (cookie = headOffice) =>
    productStockSchema.parse((await get(`products/${productId}`, cookie).expect(200)).body);
  const onHand = async (locationId: string, variantId: string) =>
    (await stockOf()).variants.find((variant) => variant.variantId === variantId)?.quantities[
      locationId
    ] ?? 0;

  beforeAll(async () => {
    context = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(context.prisma);
    s1 = (await createLocation(context.prisma, 'S1')).id;
    s2 = (await createLocation(context.prisma, 'S2')).id;
    warehouse = (await createLocation(context.prisma, 'WH', 'WAREHOUSE')).id;
    headOfficeLocation = (await createLocation(context.prisma, 'HQ', 'HEAD_OFFICE')).id;

    const category = await context.prisma.category.create({ data: { name: 'Backpack' } });
    const [colorBlack, colorBlue] = await Promise.all(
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
            { position: 1, sku: 'P00001-01', retailPrice: 1500, colorId: colorBlack?.id },
            { position: 2, sku: 'P00001-02', retailPrice: 1500, colorId: colorBlue?.id },
          ],
        },
      },
      include: { variants: { orderBy: { position: 'asc' } } },
    });
    productId = product.id;
    [black, blue] = product.variants.map((variant) => variant.id) as [string, string];

    headOffice = await user(
      'headoffice',
      [STOCK_VIEW, STOCK_ADJUST, STOCK_APPROVE, STOCK_OPENING, COST_VIEW, SYSTEM_VIEW],
      null,
      true,
    );
    manager1 = await user('manager1', [STOCK_VIEW, STOCK_ADJUST, STOCK_APPROVE], s1, true);
    manager2 = await user('manager2', [STOCK_VIEW, STOCK_ADJUST, STOCK_APPROVE], s2, true);
    keeper = await user('keeper', [STOCK_VIEW, STOCK_ADJUST], s1);
    cashier = await user('cashier', [STOCK_VIEW], s2);
  });

  afterAll(async () => {
    await context.app.close();
  });

  describe('opening stock', () => {
    it('applies at once and sets the average cost', async () => {
      const response = await opening([
        { variantId: black, quantity: 10, unitCost: '100' },
        { variantId: blue, quantity: 5, unitCost: null },
      ]).expect(200);

      expect(adjustmentSchema.parse(response.body)).toMatchObject({
        number: 'ADJ-00001',
        reason: 'OPENING',
        status: 'APPROVED',
        netQuantity: 15,
      });
      const stock = await stockOf();
      expect(stock.variants.map((variant) => [variant.quantities[s1], variant.avgCost])).toEqual([
        [10, '100.00'],
        [5, null],
      ]);
    });

    it('hides costs from those who may not see them', async () => {
      await opening([{ variantId: black, quantity: 10, unitCost: '100' }]).expect(200);

      const stock = await stockOf(cashier);
      expect(stock.variants[0]).not.toHaveProperty('avgCost');
      const movements = movementPageSchema.parse((await get('movements', keeper).expect(200)).body);
      expect(movements.items[0]).not.toHaveProperty('unitCost');
      const withCost = movementPageSchema.parse(
        (await get('movements', headOffice).expect(200)).body,
      );
      expect(withCost.items[0]?.unitCost).toBe('100.00');
    });

    it('needs its own permission and a location that holds stock', async () => {
      await opening([{ variantId: black, quantity: 1, unitCost: null }], manager1).expect(403);

      const office = await opening(
        [{ variantId: black, quantity: 1, unitCost: null }],
        headOffice,
        headOfficeLocation,
      );
      expect(office.status).toBe(400);
      expect(reasonOf(office.body)).toBe('LOCATION_HOLDS_NO_STOCK');
      expect(await context.prisma.stockMovement.count()).toBe(0);
    });
  });

  describe('adjustments', () => {
    beforeEach(async () => {
      await opening([{ variantId: black, quantity: 10, unitCost: '100' }]).expect(200);
    });

    it('moves no stock until someone else approves it', async () => {
      const requested = adjustmentSchema.parse(
        (await requestAdjustment([{ variantId: black, quantity: -2 }]).expect(200)).body,
      );
      expect(requested).toMatchObject({ status: 'PENDING', number: 'ADJ-00002' });
      expect(requested.items[0]).toMatchObject({ quantity: -2, onHand: 10 });
      expect(await onHand(s1, black)).toBe(10);

      // The keeper may ask but not approve.
      const byKeeper = await post(`adjustments/${requested.id}/approve`, { note: null }, keeper);
      expect([401, 403]).toContain(byKeeper.status);
      // To the other store's manager it is not even there.
      await post(`adjustments/${requested.id}/approve`, { note: null }, manager2).expect(404);

      const approved = adjustmentSchema.parse(
        (
          await post(`adjustments/${requested.id}/approve`, { note: 'Seen it' }, manager1).expect(
            200,
          )
        ).body,
      );
      expect(approved).toMatchObject({
        status: 'APPROVED',
        decidedBy: { fullName: 'Test manager1' },
      });
      expect(await onHand(s1, black)).toBe(8);

      const history = movementPageSchema.parse(
        (await get(`movements?variantId=${black}`, headOffice).expect(200)).body,
      );
      expect(history.items[0]).toMatchObject({
        kind: 'ADJUSTMENT',
        quantity: -2,
        qtyAfter: 8,
        reference: { label: 'ADJ-00002' },
        by: { fullName: 'Test manager1' },
      });
    });

    it('does not let anyone decide their own request', async () => {
      const own = adjustmentSchema.parse(
        (
          await requestAdjustment(
            [{ variantId: black, quantity: 1 }],
            manager1,
            s1,
            'FOUND',
          ).expect(200)
        ).body,
      );
      expect(own.canDecide).toBe(false);

      const refused = await post(`adjustments/${own.id}/approve`, { note: null }, manager1);
      expect(refused.status).toBe(403);
      expect(reasonOf(refused.body)).toBe('CANNOT_DECIDE_OWN');
    });

    it('lets an owner running the office alone decide their own, marked, until switched off', async () => {
      const owner = await ownerSession(context.app, context.prisma);
      const own = adjustmentSchema.parse(
        (
          await requestAdjustment([{ variantId: black, quantity: 1 }], owner, s1, 'FOUND').expect(
            200,
          )
        ).body,
      );
      expect(own.canDecide).toBe(true);
      await post(`adjustments/${own.id}/approve`, { note: 'Counted again' }, owner).expect(200);
      const entry = await context.prisma.auditLog.findFirstOrThrow({
        where: { action: 'stock.adjustment_approve', entityId: own.id },
      });
      expect(entry.after).toMatchObject({ selfApproved: true });

      // Once a second manager joins, the owner turns it off and the rule is back.
      await http()
        .put('/api/v1/settings/controls')
        .set('Cookie', owner)
        .send({ ownerSelfApproval: false })
        .expect(200);
      const next = adjustmentSchema.parse(
        (
          await requestAdjustment([{ variantId: black, quantity: 1 }], owner, s1, 'FOUND').expect(
            200,
          )
        ).body,
      );
      expect(next.canDecide).toBe(false);
      const refused = await post(`adjustments/${next.id}/approve`, { note: null }, owner);
      expect(reasonOf(refused.body)).toBe('CANNOT_DECIDE_OWN');
    });

    it('refuses approval that would leave stock below zero, and keeps the request pending', async () => {
      const requested = adjustmentSchema.parse(
        (await requestAdjustment([{ variantId: black, quantity: -11 }]).expect(200)).body,
      );

      const refused = await post(`adjustments/${requested.id}/approve`, { note: null }, manager1);

      expect(refused.status).toBe(409);
      expect(apiErrorSchema.parse(refused.body)).toMatchObject({
        reason: 'INSUFFICIENT_STOCK',
        details: ['P00001-01 @ S1: 10 on hand, 11 needed'],
      });
      const after = adjustmentSchema.parse(
        (await get(`adjustments/${requested.id}`, manager1).expect(200)).body,
      );
      expect(after.status).toBe('PENDING');
      expect(await onHand(s1, black)).toBe(10);
    });

    it('can be rejected, with a reason, and then not decided again', async () => {
      const requested = adjustmentSchema.parse(
        (await requestAdjustment([{ variantId: black, quantity: -1 }]).expect(200)).body,
      );

      await post(`adjustments/${requested.id}/reject`, { note: '' }, manager1).expect(400);
      const rejected = adjustmentSchema.parse(
        (
          await post(
            `adjustments/${requested.id}/reject`,
            { note: 'Bag was found' },
            manager1,
          ).expect(200)
        ).body,
      );
      expect(rejected).toMatchObject({ status: 'REJECTED', decisionNote: 'Bag was found' });

      const again = await post(`adjustments/${requested.id}/approve`, { note: null }, headOffice);
      expect(again.status).toBe(409);
      expect(reasonOf(again.body)).toBe('ADJUSTMENT_DECIDED');
      expect(await onHand(s1, black)).toBe(10);
    });

    it('is asked for only where one may adjust', async () => {
      await requestAdjustment([{ variantId: black, quantity: 1 }], keeper, s2, 'FOUND').expect(403);
      await requestAdjustment([{ variantId: black, quantity: 1 }], cashier, s2, 'FOUND').expect(
        403,
      );
      // Opening stock has its own form; it cannot be asked for here.
      await requestAdjustment([{ variantId: black, quantity: 1 }], keeper, s1, 'OPENING').expect(
        400,
      );
    });

    it('shows each person only the locations they may see', async () => {
      await requestAdjustment([{ variantId: black, quantity: -1 }]).expect(200);
      const ids = adjustmentPageSchema
        .parse((await get('adjustments', headOffice).expect(200)).body)
        .items.map((item) => item.id);

      expect(
        adjustmentPageSchema.parse((await get('adjustments', manager1).expect(200)).body).items,
      ).toHaveLength(2);
      expect(
        adjustmentPageSchema.parse((await get('adjustments', cashier).expect(200)).body).items,
      ).toEqual([]);
      await get(`adjustments/${ids[0]}`, cashier).expect(404);
      expect(
        movementPageSchema.parse((await get('movements', cashier).expect(200)).body).items,
      ).toEqual([]);
    });
  });

  describe('levels', () => {
    const levels = async (query: Record<string, string>, cookie = headOffice) =>
      stockLevelPageSchema.parse((await get('levels', cookie).query(query).expect(200)).body);

    beforeEach(async () => {
      await opening([
        { variantId: black, quantity: 3, unitCost: null },
        { variantId: blue, quantity: 20, unitCost: null },
      ]).expect(200);
      await opening(
        [{ variantId: black, quantity: 7, unitCost: null }],
        headOffice,
        warehouse,
      ).expect(200);
    });

    it('shows every stock-holding location to anyone who may see stock', async () => {
      const page = await levels({}, cashier);

      expect(page.locations.map((location) => location.code)).toEqual(['WH', 'S1', 'S2']);
      expect(
        page.items.map((row) => [
          row.sku,
          row.quantities[s1] ?? 0,
          row.quantities[warehouse] ?? 0,
          row.total,
        ]),
      ).toEqual([
        ['P00001-01', 3, 7, 10],
        ['P00001-02', 20, 0, 20],
      ]);
    });

    it('lists what is low, by the levels each location set', async () => {
      await http()
        .put(`/api/v1/inventory/levels/${s1}/${black}/reorder-level`)
        .set('Cookie', keeper)
        .send({ reorderLevel: 5 })
        .expect(204);
      await http()
        .put(`/api/v1/inventory/levels/${s1}/${blue}/reorder-level`)
        .set('Cookie', keeper)
        .send({ reorderLevel: 5 })
        .expect(204);

      expect((await levels({ status: 'low' })).items.map((row) => row.sku)).toEqual(['P00001-01']);
      expect((await levels({ status: 'low', locationId: warehouse })).items).toEqual([]);
      expect((await levels({ status: 'low', locationId: s1 })).items[0]?.reorderLevels[s1]).toBe(5);
      // Out of stock: nothing at S2 for either; the blue bag has none in the warehouse.
      expect((await levels({ status: 'out', locationId: s2 })).items).toHaveLength(2);
      expect(
        (await levels({ status: 'out', locationId: warehouse })).items.map((row) => row.sku),
      ).toEqual(['P00001-02']);
      expect((await levels({ status: 'out' })).items).toEqual([]);
    });

    it('lets only those who adjust a location set its low-stock levels', async () => {
      const path = `/api/v1/inventory/levels/${s1}/${black}/reorder-level`;
      await http().put(path).set('Cookie', cashier).send({ reorderLevel: 2 }).expect(403);
      await http()
        .put(`/api/v1/inventory/levels/${s2}/${black}/reorder-level`)
        .set('Cookie', keeper)
        .send({ reorderLevel: 2 })
        .expect(403);
      await http().put(path).set('Cookie', keeper).send({ reorderLevel: -1 }).expect(400);
      await http().put(path).set('Cookie', keeper).send({ reorderLevel: null }).expect(204);
    });

    it("pages by product, so a product's variants stay together", async () => {
      const page = await levels({ pageSize: '1' });

      expect(page.meta.totalItems).toBe(1);
      expect(page.items.map((row) => row.sku)).toEqual(['P00001-01', 'P00001-02']);
      expect(new Set(page.items.map((row) => row.productId)).size).toBe(1);
    });

    it('finds by name, SKU or barcode', async () => {
      expect((await levels({ search: 'p00001-02' })).items.map((row) => row.sku)).toEqual([
        'P00001-02',
      ]);
      expect((await levels({ search: 'school' })).items).toHaveLength(2);
    });
  });

  it('reconciles the ledger with the levels', async () => {
    await opening([{ variantId: black, quantity: 4, unitCost: null }]).expect(200);

    const result = reconciliationSchema.parse(
      (await get('reconciliation', headOffice).expect(200)).body,
    );
    expect(result).toMatchObject({ levels: 1, mismatches: [] });
    await get('reconciliation', manager1).expect(403);
  });
});
