import {
  apiErrorSchema,
  goodsReceiptSchema,
  PERMISSIONS,
  purchaseOrderSchema,
  supplierPageSchema,
  supplierPaymentSchema,
  supplierSchema,
  supplierStatementSchema,
  type Permission,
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
} = PERMISSIONS;

const today = () => new Date().toISOString().slice(0, 10);
const daysAgo = (days: number) =>
  new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

describe('Purchasing', () => {
  let context: TestApp;
  const http = () => request(context.app.getHttpServer());
  const reasonOf = (body: unknown) => apiErrorSchema.parse(body).reason;

  let wh: string;
  let s2: string;
  let black: string;
  let blue: string;
  let head: string;
  let keeper: string;
  let accountant: string;
  let manager2: string;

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

  const newSupplier = async (extra: object = {}) =>
    supplierSchema.parse(
      (
        await call('post', 'suppliers', head)
          .send({
            name: 'Padma Bag House',
            phone: '01700000000',
            address: null,
            note: null,
            paymentTermDays: 0,
            openingBalance: null,
            ...extra,
          })
          .expect(200)
      ).body,
    );
  const supplierOf = async (id: string, cookie = head) =>
    supplierSchema.parse((await call('get', `suppliers/${id}`, cookie).expect(200)).body);
  const order = (supplierId: string, place = true, lines?: object[]) =>
    call('post', 'purchase-orders', head).send({
      supplierId,
      locationId: wh,
      expectedOn: null,
      note: null,
      place,
      lines: lines ?? [
        { variantId: black, quantity: 10, unitPrice: '600' },
        { variantId: blue, quantity: 5, unitPrice: '1200' },
      ],
    });
  const receive = (cookie: string, body: object) =>
    call('post', 'goods-receipts', cookie).send({
      locationId: wh,
      orderId: null,
      supplierBillNo: null,
      billDate: today(),
      note: null,
      discount: '0',
      transportCost: '0',
      payNow: null,
      ...body,
    });
  const stockAt = async (variantId: string, locationId = wh) =>
    (
      await context.prisma.stockLevel.findUnique({
        where: { locationId_variantId: { locationId, variantId } },
      })
    )?.qtyOnHand ?? 0;
  const avgCost = async (variantId: string) =>
    (
      await context.prisma.productVariant.findUniqueOrThrow({ where: { id: variantId } })
    ).avgCost?.toFixed(2);

  beforeAll(async () => {
    context = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(context.prisma);
    wh = (await createLocation(context.prisma, 'WH', 'WAREHOUSE')).id;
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
      ],
      null,
      true,
    );
    keeper = await user('keeper', [PURCHASE_VIEW, PURCHASE_RECEIVE, STOCK_VIEW], wh);
    accountant = await user('accountant', [PURCHASE_VIEW, SUPPLIER_PAY, COST_VIEW], null, true);
    manager2 = await user('manager2', [PURCHASE_VIEW, PURCHASE_RECEIVE], s2);
  });

  afterAll(async () => {
    await context.app.close();
  });

  describe('suppliers', () => {
    it('starts with what the paper books say is owed', async () => {
      const supplier = await newSupplier({ openingBalance: '5000' });
      expect(supplier).toMatchObject({ code: 'SUP-0001', balance: '5000.00', overdue: '5000.00' });

      const statement = supplierStatementSchema.parse(
        (await call('get', `suppliers/${supplier.id}/statement`, head).expect(200)).body,
      );
      expect(statement.items).toEqual([
        expect.objectContaining({ kind: 'OPENING', amount: '5000.00', balance: '5000.00' }),
      ]);
    });

    it('hides what is owed from those who do not see costs', async () => {
      const supplier = await newSupplier({ openingBalance: '5000' });
      const seen = await supplierOf(supplier.id, keeper);
      expect(seen.balance).toBeUndefined();
      await call('get', `suppliers/${supplier.id}/statement`, keeper).expect(403);
      await call('post', 'suppliers', keeper)
        .send({
          name: 'X Co',
          phone: null,
          address: null,
          note: null,
          paymentTermDays: 0,
          openingBalance: null,
        })
        .expect(403);
    });
  });

  describe('orders and receiving', () => {
    it('receives an order in parts, at the order price, without showing it to the keeper', async () => {
      const supplier = await newSupplier();
      const placed = purchaseOrderSchema.parse((await order(supplier.id).expect(200)).body);
      expect(placed).toMatchObject({ number: 'PO-00001', status: 'ORDERED', total: '12000.00' });

      const seenByKeeper = purchaseOrderSchema.parse(
        (await call('get', `purchase-orders/${placed.id}`, keeper).expect(200)).body,
      );
      expect(seenByKeeper.total).toBeUndefined();
      expect(seenByKeeper.lines[0]?.unitPrice).toBeUndefined();
      expect(seenByKeeper.can.receive).toBe(true);

      const first = goodsReceiptSchema.parse(
        (
          await receive(keeper, {
            supplierId: supplier.id,
            orderId: placed.id,
            lines: [{ variantId: black, quantity: 6, unitPrice: null }],
          }).expect(200)
        ).body,
      );
      expect(first).toMatchObject({ number: 'GRN-00001', units: 6, money: null });
      expect(first.lines[0]?.unitPrice).toBeUndefined();
      expect(await stockAt(black)).toBe(6);
      expect(await avgCost(black)).toBe('600.00');
      expect((await supplierOf(supplier.id)).balance).toBe('3600.00');

      const partial = purchaseOrderSchema.parse(
        (await call('get', `purchase-orders/${placed.id}`, head).expect(200)).body,
      );
      expect(partial).toMatchObject({ status: 'PARTIAL', receivedUnits: 6 });

      const over = await receive(keeper, {
        supplierId: supplier.id,
        orderId: placed.id,
        lines: [{ variantId: black, quantity: 5, unitPrice: null }],
      }).expect(409);
      expect(reasonOf(over.body)).toBe('OVER_RECEIVED');

      await receive(keeper, {
        supplierId: supplier.id,
        orderId: placed.id,
        lines: [
          { variantId: black, quantity: 4, unitPrice: null },
          { variantId: blue, quantity: 5, unitPrice: null },
        ],
      }).expect(200);
      const done = purchaseOrderSchema.parse(
        (await call('get', `purchase-orders/${placed.id}`, head).expect(200)).body,
      );
      expect(done).toMatchObject({ status: 'RECEIVED', receivedUnits: 15 });
      expect((await supplierOf(supplier.id)).balance).toBe('12000.00');
    });

    it('keeps prices, discounts and transport to those who see costs', async () => {
      const supplier = await newSupplier();
      const direct = await receive(keeper, {
        supplierId: supplier.id,
        lines: [{ variantId: black, quantity: 1, unitPrice: '600' }],
      }).expect(403);
      expect(reasonOf(direct.body)).toBe('PERMISSION_DENIED');

      const placed = purchaseOrderSchema.parse((await order(supplier.id).expect(200)).body);
      await receive(keeper, {
        supplierId: supplier.id,
        orderId: placed.id,
        transportCost: '100',
        lines: [{ variantId: black, quantity: 1, unitPrice: null }],
      }).expect(403);
    });

    it('shares discount and transport into the cost, and records the bill', async () => {
      const supplier = await newSupplier({ paymentTermDays: 30 });
      const receipt = goodsReceiptSchema.parse(
        (
          await receive(head, {
            supplierId: supplier.id,
            supplierBillNo: 'INV-77',
            transportCost: '300',
            lines: [
              { variantId: black, quantity: 10, unitPrice: '600' },
              { variantId: blue, quantity: 5, unitPrice: '1200' },
            ],
          }).expect(200)
        ).body,
      );
      expect(receipt.money).toEqual({
        subtotal: '12000.00',
        discount: '0.00',
        transportCost: '300.00',
        total: '12300.00',
        paid: '0.00',
      });
      expect(receipt.lines.map((line) => line.landedUnitCost)).toEqual(['615.0000', '1230.0000']);
      expect(await avgCost(black)).toBe('615.00');

      const due = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      expect(receipt.dueDate).toBe(due);
      // Not due for a month: owed, but not overdue.
      expect(await supplierOf(supplier.id)).toMatchObject({ balance: '12300.00', overdue: '0.00' });
    });

    it('refuses a discount larger than the goods', async () => {
      const supplier = await newSupplier();
      const response = await receive(head, {
        supplierId: supplier.id,
        discount: '700',
        lines: [{ variantId: black, quantity: 1, unitPrice: '600' }],
      }).expect(400);
      expect(reasonOf(response.body)).toBe('DISCOUNT_TOO_LARGE');
    });

    it('keeps each location to its own orders', async () => {
      const supplier = await newSupplier();
      const placed = purchaseOrderSchema.parse((await order(supplier.id).expect(200)).body);
      await call('get', `purchase-orders/${placed.id}`, manager2).expect(404);
      await receive(manager2, {
        supplierId: supplier.id,
        orderId: placed.id,
        lines: [{ variantId: black, quantity: 1, unitPrice: null }],
      }).expect(403);
    });

    it('closes a part-received order and cancels only an untouched one', async () => {
      const supplier = await newSupplier();
      const placed = purchaseOrderSchema.parse((await order(supplier.id).expect(200)).body);
      await receive(head, {
        supplierId: supplier.id,
        orderId: placed.id,
        lines: [{ variantId: black, quantity: 2, unitPrice: null }],
      }).expect(200);
      expect(
        reasonOf(
          (await call('post', `purchase-orders/${placed.id}/cancel`, head).expect(409)).body,
        ),
      ).toBe('ORDER_STATUS');
      const closed = purchaseOrderSchema.parse(
        (await call('post', `purchase-orders/${placed.id}/close`, head).expect(200)).body,
      );
      expect(closed.status).toBe('CLOSED');
      const late = await receive(head, {
        supplierId: supplier.id,
        orderId: placed.id,
        lines: [{ variantId: black, quantity: 1, unitPrice: null }],
      }).expect(409);
      expect(reasonOf(late.body)).toBe('ORDER_NOT_OPEN');

      const draft = purchaseOrderSchema.parse((await order(supplier.id, false).expect(200)).body);
      expect(draft.can).toMatchObject({ edit: true, place: true, cancel: true });
      const cancelled = purchaseOrderSchema.parse(
        (await call('post', `purchase-orders/${draft.id}/cancel`, head).expect(200)).body,
      );
      expect(cancelled.status).toBe('CANCELLED');
    });
  });

  describe('payments and voids', () => {
    it('pays on receipt, and voids in the right order', async () => {
      const supplier = await newSupplier();
      const receipt = goodsReceiptSchema.parse(
        (
          await receive(head, {
            supplierId: supplier.id,
            payNow: { amount: '2000', method: 'BKASH', reference: 'TX123' },
            lines: [{ variantId: black, quantity: 10, unitPrice: '600' }],
          }).expect(200)
        ).body,
      );
      expect(receipt.money?.paid).toBe('2000.00');
      expect((await supplierOf(supplier.id)).balance).toBe('4000.00');

      const blocked = await call('post', `goods-receipts/${receipt.id}/void`, head)
        .send({ reason: 'Wrong supplier' })
        .expect(409);
      expect(reasonOf(blocked.body)).toBe('RECEIPT_HAS_PAYMENTS');

      const payment = receipt.payments[0];
      const voidedPayment = supplierPaymentSchema.parse(
        (
          await call('post', `supplier-payments/${payment?.id ?? ''}/void`, accountant)
            .send({ reason: 'Entered on the wrong bill' })
            .expect(200)
        ).body,
      );
      expect(voidedPayment.status).toBe('VOIDED');
      expect((await supplierOf(supplier.id)).balance).toBe('6000.00');
      await call('post', `supplier-payments/${payment?.id ?? ''}/void`, accountant)
        .send({ reason: 'Again' })
        .expect(409);

      const voided = goodsReceiptSchema.parse(
        (
          await call('post', `goods-receipts/${receipt.id}/void`, head)
            .send({ reason: 'Wrong supplier' })
            .expect(200)
        ).body,
      );
      expect(voided.status).toBe('VOIDED');
      expect(await stockAt(black)).toBe(0);
      expect((await supplierOf(supplier.id)).balance).toBe('0.00');

      const statement = supplierStatementSchema.parse(
        (await call('get', `suppliers/${supplier.id}/statement`, accountant).expect(200)).body,
      );
      expect(statement.items.map((entry) => [entry.kind, entry.amount, entry.balance])).toEqual([
        ['BILL_VOID', '-6000.00', '0.00'],
        ['PAYMENT_VOID', '2000.00', '6000.00'],
        ['PAYMENT', '-2000.00', '4000.00'],
        ['BILL', '6000.00', '6000.00'],
      ]);
    });

    it('cannot void a receipt whose stock is gone', async () => {
      const supplier = await newSupplier();
      const receipt = goodsReceiptSchema.parse(
        (
          await receive(head, {
            supplierId: supplier.id,
            lines: [{ variantId: black, quantity: 3, unitPrice: '600' }],
          }).expect(200)
        ).body,
      );
      // Two of the three are written off as damaged, approved by someone else.
      const approver = await user('approver', [STOCK_VIEW, STOCK_APPROVE], null, true);
      const adjustment = await call('post', 'inventory/adjustments', head)
        .send({
          locationId: wh,
          reason: 'DAMAGED',
          note: null,
          lines: [{ variantId: black, quantity: -2 }],
        })
        .expect(200);
      await call('post', `inventory/adjustments/${adjustment.body.id}/approve`, approver)
        .send({ note: null })
        .expect(200);

      const refused = await call('post', `goods-receipts/${receipt.id}/void`, head)
        .send({ reason: 'Mistake' })
        .expect(409);
      expect(reasonOf(refused.body)).toBe('INSUFFICIENT_STOCK');
    });

    it('voiding a receipt puts its order back', async () => {
      const supplier = await newSupplier();
      const placed = purchaseOrderSchema.parse((await order(supplier.id).expect(200)).body);
      const receipt = goodsReceiptSchema.parse(
        (
          await receive(keeper, {
            supplierId: supplier.id,
            orderId: placed.id,
            lines: [{ variantId: black, quantity: 10, unitPrice: null }],
          }).expect(200)
        ).body,
      );
      await call('post', `goods-receipts/${receipt.id}/void`, head)
        .send({ reason: 'Counted twice' })
        .expect(200);
      const after = purchaseOrderSchema.parse(
        (await call('get', `purchase-orders/${placed.id}`, head).expect(200)).body,
      );
      expect(after).toMatchObject({ status: 'ORDERED', receivedUnits: 0 });
    });

    it('records payments by those allowed, dated today or earlier', async () => {
      const supplier = await newSupplier({ openingBalance: '3000' });
      const pay = (cookie: string, paidOn = today()) =>
        call('post', 'supplier-payments', cookie).send({
          supplierId: supplier.id,
          amount: '1000',
          method: 'CASH',
          reference: null,
          paidOn,
          note: null,
        });
      const paid = supplierPaymentSchema.parse((await pay(accountant).expect(200)).body);
      expect(paid).toMatchObject({ number: 'SPY-00001', amount: '1000.00', status: 'POSTED' });
      expect((await supplierOf(supplier.id)).balance).toBe('2000.00');

      const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      expect(reasonOf((await pay(accountant, tomorrow).expect(400)).body)).toBe('DATE_IN_FUTURE');
      // Refused: no two-step sign-in (401) and no permission (403) either way.
      const refused = await pay(keeper);
      expect([401, 403]).toContain(refused.status);
    });

    it('works out what is overdue, oldest bills first', async () => {
      const late = await newSupplier({ name: 'Late Co' });
      await receive(head, {
        supplierId: late.id,
        billDate: daysAgo(10),
        lines: [{ variantId: black, quantity: 10, unitPrice: '100' }],
      }).expect(200);
      await receive(head, {
        supplierId: late.id,
        lines: [{ variantId: blue, quantity: 1, unitPrice: '500' }],
      }).expect(200);
      // 1000 due ten days ago, 500 due tomorrow; 400 paid off the oldest.
      await call('post', 'supplier-payments', accountant)
        .send({
          supplierId: late.id,
          amount: '400',
          method: 'CASH',
          reference: null,
          paidOn: today(),
          note: null,
        })
        .expect(200);
      expect(await supplierOf(late.id)).toMatchObject({ balance: '1100.00', overdue: '600.00' });

      const onTime = await newSupplier({ name: 'On Time Co' });
      await receive(head, {
        supplierId: onTime.id,
        lines: [{ variantId: blue, quantity: 1, unitPrice: '500' }],
      }).expect(200);

      const overdue = supplierPageSchema.parse(
        (await call('get', 'suppliers?overdue=true', head).expect(200)).body,
      );
      expect(overdue.items.map((item) => item.name)).toEqual(['Late Co']);
    });
  });
});
