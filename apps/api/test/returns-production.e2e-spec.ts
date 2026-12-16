import {
  apiErrorSchema,
  goodsReceiptSchema,
  PERMISSIONS,
  productionReceiptSchema,
  purchaseOrderSchema,
  purchaseReturnSchema,
  restockListSchema,
  supplierSchema,
  supplierStatementSchema,
  type Permission,
  shopToday,
} from '@bag-erp/shared';
import request from 'supertest';
import { createLocation, signIn, signInWithMfa } from './support/actors.js';
import { createTestApp, createUser, resetDatabase, type TestApp } from './support/app.js';

const {
  PURCHASE_VIEW,
  PURCHASE_ORDER,
  PURCHASE_RECEIVE,
  PURCHASE_VOID,
  SUPPLIER_PAY,
  COST_VIEW,
  STOCK_VIEW,
  STOCK_ADJUST,
  STOCK_APPROVE,
  PRODUCTION_RECEIVE,
} = PERMISSIONS;

// The shop's calendar (UTC+6), as the API counts it.
const today = () => shopToday();

describe('Returns, production and restock', () => {
  let context: TestApp;
  const http = () => request(context.app.getHttpServer());
  const reasonOf = (body: unknown) => apiErrorSchema.parse(body).reason;

  let wh: string;
  let factory: string;
  let black: string;
  let blue: string;
  let supplierId: string;
  let head: string;
  let keeper: string;
  let maker: string;
  let approver: string;

  const user = async (
    username: string,
    permissions: Permission[],
    locationId: string | null,
    mfa = false,
  ) => {
    await createUser(context.prisma, { username, permissions, locationId });
    return mfa ? signInWithMfa(context.app, username) : signIn(context.app, username);
  };
  const call = (method: 'get' | 'post' | 'put', path: string, cookie: string) =>
    http()[method](`/api/v1/${path}`).set('Cookie', cookie);
  const stockAt = async (variantId: string, locationId = wh) =>
    (
      await context.prisma.stockLevel.findUnique({
        where: { locationId_variantId: { locationId, variantId } },
      })
    )?.qtyOnHand ?? 0;
  const avgCost = async (variantId: string) =>
    (
      await context.prisma.productVariant.findUniqueOrThrow({ where: { id: variantId } })
    ).avgCost?.toFixed(2) ?? null;
  const balance = async () =>
    supplierSchema.parse((await call('get', `suppliers/${supplierId}`, head).expect(200)).body)
      .balance;
  /** 10 black at 600 with 100 transport: each cost 610. */
  const receiveTen = async () =>
    goodsReceiptSchema.parse(
      (
        await call('post', 'goods-receipts', head)
          .send({
            supplierId,
            locationId: wh,
            orderId: null,
            supplierBillNo: null,
            billDate: today(),
            note: null,
            discount: '0',
            transportCost: '100',
            payNow: null,
            lines: [{ variantId: black, quantity: 10, unitPrice: '600' }],
          })
          .expect(200)
      ).body,
    );
  const returnGoods = (cookie: string, body: object) =>
    call('post', 'purchase-returns', cookie).send({
      supplierId,
      locationId: wh,
      receiptId: null,
      note: null,
      ...body,
    });

  beforeAll(async () => {
    context = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(context.prisma);
    wh = (await createLocation(context.prisma, 'WH', 'WAREHOUSE')).id;
    factory = (await createLocation(context.prisma, 'FAC', 'FACTORY')).id;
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
            retailPrice: 1500,
            colorId: colour.id,
          })),
        },
      },
      include: { variants: { orderBy: { position: 'asc' } } },
    });
    [black, blue] = product.variants.map((variant) => variant.id) as [string, string];

    head = await user(
      'head',
      [
        PURCHASE_VIEW,
        PURCHASE_ORDER,
        PURCHASE_RECEIVE,
        PURCHASE_VOID,
        SUPPLIER_PAY,
        COST_VIEW,
        STOCK_VIEW,
        STOCK_ADJUST,
        PRODUCTION_RECEIVE,
      ],
      null,
      true,
    );
    keeper = await user('keeper', [PURCHASE_VIEW, PURCHASE_RECEIVE, STOCK_VIEW], wh);
    maker = await user('maker', [STOCK_VIEW, PRODUCTION_RECEIVE], factory);
    approver = await user('approver', [STOCK_VIEW, STOCK_APPROVE], null, true);
    supplierId = supplierSchema.parse(
      (
        await call('post', 'suppliers', head)
          .send({
            name: 'Padma Bag House',
            phone: null,
            address: null,
            note: null,
            paymentTermDays: 0,
            openingBalance: null,
          })
          .expect(200)
      ).body,
    ).id;
  });

  afterAll(async () => {
    await context.app.close();
  });

  describe('returns to suppliers', () => {
    it('credits a return at what the goods cost on their receipt', async () => {
      const receipt = await receiveTen();
      const returned = purchaseReturnSchema.parse(
        (
          await returnGoods(keeper, {
            receiptId: receipt.id,
            lines: [{ variantId: black, quantity: 3 }],
          }).expect(200)
        ).body,
      );
      expect(returned).toMatchObject({ number: 'PRT-00001', units: 3 });
      // The keeper sees no money.
      expect(returned.total).toBeUndefined();
      expect(returned.lines[0]?.unitCost).toBeUndefined();

      expect(await stockAt(black)).toBe(7);
      expect(await balance()).toBe('4270.00');
      const seen = purchaseReturnSchema.parse(
        (await call('get', `purchase-returns/${returned.id}`, head).expect(200)).body,
      );
      expect(seen.total).toBe('1830.00');

      const statement = supplierStatementSchema.parse(
        (await call('get', `suppliers/${supplierId}/statement`, head).expect(200)).body,
      );
      expect(statement.items[0]).toMatchObject({
        kind: 'RETURN',
        amount: '-1830.00',
        document: { type: 'purchase_return', number: 'PRT-00001' },
      });
    });

    it('returns no more than arrived, and only what arrived', async () => {
      const receipt = await receiveTen();
      await returnGoods(keeper, {
        receiptId: receipt.id,
        lines: [{ variantId: black, quantity: 3 }],
      }).expect(200);
      const over = await returnGoods(keeper, {
        receiptId: receipt.id,
        lines: [{ variantId: black, quantity: 8 }],
      }).expect(409);
      expect(reasonOf(over.body)).toBe('OVER_RETURNED');
      const other = await returnGoods(keeper, {
        receiptId: receipt.id,
        lines: [{ variantId: blue, quantity: 1 }],
      }).expect(400);
      expect(reasonOf(other.body)).toBe('NOT_ON_RECEIPT');
    });

    it('credits a return without a receipt at the average cost', async () => {
      await receiveTen();
      const returned = purchaseReturnSchema.parse(
        (await returnGoods(head, { lines: [{ variantId: black, quantity: 2 }] }).expect(200)).body,
      );
      expect(returned.total).toBe('1220.00');
      const uncosted = await returnGoods(head, {
        lines: [{ variantId: blue, quantity: 1 }],
      }).expect(400);
      expect(reasonOf(uncosted.body)).toBe('NO_COST');
    });

    it('voids a return, and keeps a receipt with returns from being voided', async () => {
      const receipt = await receiveTen();
      const returned = purchaseReturnSchema.parse(
        (
          await returnGoods(head, {
            receiptId: receipt.id,
            lines: [{ variantId: black, quantity: 4 }],
          }).expect(200)
        ).body,
      );
      const blocked = await call('post', `goods-receipts/${receipt.id}/void`, head)
        .send({ reason: 'Wrong bill' })
        .expect(409);
      expect(reasonOf(blocked.body)).toBe('RECEIPT_HAS_RETURNS');

      const voided = purchaseReturnSchema.parse(
        (
          await call('post', `purchase-returns/${returned.id}/void`, head)
            .send({ reason: 'The supplier refused them' })
            .expect(200)
        ).body,
      );
      expect(voided.status).toBe('VOIDED');
      expect(await stockAt(black)).toBe(10);
      expect(await balance()).toBe('6100.00');

      await call('post', `goods-receipts/${receipt.id}/void`, head)
        .send({ reason: 'Wrong bill' })
        .expect(200);
      expect(await balance()).toBe('0.00');
    });
  });

  describe('production', () => {
    it('puts finished bags in without a cost, leaving the average as it was', async () => {
      await receiveTen();
      const made = productionReceiptSchema.parse(
        (
          await call('post', 'production-receipts', maker)
            .send({
              locationId: factory,
              note: null,
              lines: [{ variantId: black, quantity: 5, unitCost: null }],
            })
            .expect(200)
        ).body,
      );
      expect(made).toMatchObject({ number: 'PRD-00001', units: 5 });
      expect(await stockAt(black, factory)).toBe(5);
      expect(await avgCost(black)).toBe('610.00');

      const costed = await call('post', 'production-receipts', maker)
        .send({
          locationId: factory,
          note: null,
          lines: [{ variantId: black, quantity: 1, unitCost: '500' }],
        })
        .expect(403);
      expect(reasonOf(costed.body)).toBe('PERMISSION_DENIED');
      await call('post', 'production-receipts', maker)
        .send({
          locationId: wh,
          note: null,
          lines: [{ variantId: black, quantity: 1, unitCost: null }],
        })
        .expect(403);
    });

    it('moves the average when made at a known cost', async () => {
      await receiveTen();
      await call('post', 'production-receipts', head)
        .send({
          locationId: wh,
          note: null,
          lines: [{ variantId: black, quantity: 10, unitCost: '410' }],
        })
        .expect(200);
      // (10 × 610 + 10 × 410) / 20
      expect(await avgCost(black)).toBe('510.00');
    });

    it('is voided by someone other than whoever entered it', async () => {
      const made = productionReceiptSchema.parse(
        (
          await call('post', 'production-receipts', head)
            .send({
              locationId: wh,
              note: null,
              lines: [{ variantId: blue, quantity: 4, unitCost: null }],
            })
            .expect(200)
        ).body,
      );
      const headApproves = await user(
        'headapprover',
        [STOCK_VIEW, STOCK_APPROVE, PRODUCTION_RECEIVE],
        null,
        true,
      );
      const own = productionReceiptSchema.parse(
        (
          await call('post', 'production-receipts', headApproves)
            .send({
              locationId: wh,
              note: null,
              lines: [{ variantId: black, quantity: 1, unitCost: null }],
            })
            .expect(200)
        ).body,
      );
      const refused = await call('post', `production-receipts/${own.id}/void`, headApproves)
        .send({ reason: 'Counted twice' })
        .expect(403);
      expect(reasonOf(refused.body)).toBe('CANNOT_DECIDE_OWN');

      await call('post', `production-receipts/${made.id}/void`, approver)
        .send({ reason: 'Counted twice' })
        .expect(200);
      expect(await stockAt(blue)).toBe(0);
    });
  });

  describe('to restock', () => {
    it('suggests what to buy, minus what is already on order', async () => {
      await receiveTen();
      // Low at 15: 10 held, so fill up to 30.
      await call('put', `inventory/levels/${wh}/${black}/reorder-level`, head)
        .send({ reorderLevel: 15 })
        .expect(204);
      const before = restockListSchema.parse(
        (await call('get', `restock?locationId=${wh}`, head).expect(200)).body,
      );
      expect(before.rows).toEqual([
        expect.objectContaining({
          sku: 'P00001-01',
          onHand: 10,
          reorderLevel: 15,
          onOrder: 0,
          suggested: 20,
          lastPurchase: expect.objectContaining({
            supplier: { id: supplierId, name: 'Padma Bag House' },
            unitCost: '610.00',
          }),
        }),
      ]);

      purchaseOrderSchema.parse(
        (
          await call('post', 'purchase-orders', head)
            .send({
              supplierId,
              locationId: wh,
              expectedOn: null,
              note: null,
              place: true,
              lines: [{ variantId: black, quantity: 12, unitPrice: '600' }],
            })
            .expect(200)
        ).body,
      );
      const after = restockListSchema.parse(
        (await call('get', `restock?locationId=${wh}`, keeper).expect(200)).body,
      );
      expect(after.rows[0]).toMatchObject({ onOrder: 12, suggested: 8 });
      expect(after.rows[0]?.lastPurchase?.unitCost).toBeUndefined();

      const elsewhere = restockListSchema.parse(
        (
          await call(
            'get',
            `restock?locationId=${wh}&supplierId=00000000-0000-7000-8000-000000000000`,
            head,
          ).expect(200)
        ).body,
      );
      expect(elsewhere.rows).toEqual([]);

      const sheet = await call('get', `restock/export?locationId=${wh}`, head).expect(200);
      expect(sheet.headers['content-type']).toContain('spreadsheetml');
    });
  });
});
