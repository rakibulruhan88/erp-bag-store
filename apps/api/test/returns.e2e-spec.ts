import {
  apiErrorSchema,
  customerLedgerPageSchema,
  customerPaymentSchema,
  customerSchema,
  daySummarySchema,
  PERMISSIONS,
  saleReturnSchema,
  saleSchema,
  shiftSchema,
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
  P.STOCK_VIEW,
  P.DISCOUNT_GIVE,
  P.SALE_RETURN,
  P.CUSTOMER_VIEW,
  P.CUSTOMER_MANAGE,
  P.CREDIT_GIVE,
  P.CUSTOMER_COLLECT,
];
const MANAGER: Permission[] = [...SELLER, P.SALE_RETURN_LATE, P.SALE_VOID, P.CUSTOMER_PAYMENT_VOID];

describe('Returns, exchanges, voids and merges', () => {
  let context: TestApp;
  const http = () => request(context.app.getHttpServer());
  const reasonOf = (body: unknown) => apiErrorSchema.parse(body).reason;
  const detailsOf = (body: unknown) => apiErrorSchema.parse(body).details;

  let s1: string;
  let s2: string;
  let black: string;
  let blue: string;
  let cashier: string;
  let otherStore: string;
  let manager: string;
  let boss: string;

  const call = (method: 'get' | 'post' | 'put', path: string, cookie: string) =>
    http()[method](`/api/v1/${path}`).set('Cookie', cookie);
  const stockAt = async (variantId: string, locationId = s1) =>
    (
      await context.prisma.stockLevel.findUnique({
        where: { locationId_variantId: { locationId, variantId } },
      })
    )?.qtyOnHand ?? 0;
  const openShift = async (cookie = cashier, locationId = s1, openingCash = '1000') =>
    shiftSchema.parse(
      (await call('post', 'shifts', cookie).send({ locationId, openingCash }).expect(200)).body,
    );
  const readShift = async (id: string) =>
    shiftSchema.parse((await call('get', `shifts/${id}`, manager).expect(200)).body);
  /** Two black at 1500 and one blue at 950, 150 off the bill: 3800, paid in cash. */
  const sell = async (cookie = cashier, body: object = {}) =>
    saleSchema.parse(
      (
        await call('post', 'sales', cookie)
          .send({
            idempotencyKey: randomUUID(),
            locationId: s1,
            lines: [
              { variantId: black, quantity: 2, discount: '0' },
              { variantId: blue, quantity: 1, discount: '0' },
            ],
            billDiscount: '150',
            payments: [{ method: 'CASH', amount: '3800', reference: null }],
            cashTendered: null,
            expectedTotal: '3800',
            note: null,
            ...body,
          })
          .expect(200)
      ).body,
    );
  const lineOf = (sale: { lines: Array<{ variantId: string; saleLineId: string }> }, id: string) =>
    sale.lines.find((line) => line.variantId === id)?.saleLineId ?? '';
  const giveBack = (cookie: string, body: object) =>
    call('post', 'sale-returns', cookie).send({
      idempotencyKey: randomUUID(),
      locationId: s1,
      toAccount: '0',
      refund: null,
      exchange: '0',
      reason: null,
      ...body,
    });
  const setPin = (cookie: string, pin = '2468') =>
    call('put', 'me/approval-pin', cookie).send({ pin, password: TEST_PASSWORD }).expect(204);
  const addCustomer = async (cookie: string, phone: string, openingBalance = '0') =>
    customerSchema.parse(
      (
        await call('post', 'customers', cookie)
          .send({
            name: `Customer ${phone}`,
            phone,
            address: null,
            note: null,
            kind: 'RETAIL',
            openingBalance,
          })
          .expect(200)
      ).body,
    );
  const balanceOf = async (id: string) =>
    customerSchema.parse((await call('get', `customers/${id}`, manager).expect(200)).body).balance;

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
    const inventory = context.app.get(InventoryService);
    await context.prisma.$transaction((tx) =>
      inventory.post(tx, {
        kind: 'OPENING',
        lines: [
          { locationId: s1, variantId: black, quantity: 10, unitCost: null },
          { locationId: s1, variantId: blue, quantity: 10, unitCost: null },
        ],
        actorId: null,
      }),
    );
    await createUser(context.prisma, { username: 'cashier', permissions: SELLER, locationId: s1 });
    cashier = await signIn(context.app, 'cashier');
    await createUser(context.prisma, { username: 'other', permissions: SELLER, locationId: s2 });
    otherStore = await signIn(context.app, 'other');
    await createUser(context.prisma, { username: 'manager', permissions: MANAGER, locationId: s1 });
    manager = await signIn(context.app, 'manager');
    await createUser(context.prisma, {
      username: 'boss',
      permissions: [...MANAGER, P.CUSTOMER_MERGE],
      locationId: null,
    });
    boss = await signIn(context.app, 'boss');
  });

  afterAll(async () => {
    await context.app.close();
  });

  describe('taking goods back', () => {
    it('pays back each piece its share of the bill discount, exactly, and restocks it', async () => {
      const shift = await openShift();
      const sale = await sell();
      // 3800 shared over 3000 and 950: black 2886.08 for two, blue 913.92.
      expect(sale.lines.map((line) => line.share)).toEqual(['2886.08', '913.92']);

      const first = saleReturnSchema.parse(
        (
          await giveBack(cashier, {
            saleId: sale.id,
            lines: [{ saleLineId: lineOf(sale, black), quantity: 1 }],
            refund: { method: 'CASH', amount: '1443.04', reference: null },
          }).expect(200)
        ).body,
      );
      expect(first).toMatchObject({ number: 'RET-00001', value: '1443.04', exchangeLeft: '0.00' });
      expect(await stockAt(black)).toBe(9);
      expect(await readShift(shift.id)).toMatchObject({
        refunded: '1443.04',
        expectedCash: '3356.96',
      });

      const tooMany = await giveBack(cashier, {
        saleId: sale.id,
        lines: [{ saleLineId: lineOf(sale, black), quantity: 2 }],
        refund: { method: 'CASH', amount: '1443.04', reference: null },
      }).expect(409);
      expect(reasonOf(tooMany.body)).toBe('RETURN_MORE_THAN_SOLD');
      expect(detailsOf(tooMany.body)).toEqual(['P00001-01']);

      const wrongSplit = await giveBack(cashier, {
        saleId: sale.id,
        lines: [{ saleLineId: lineOf(sale, black), quantity: 1 }],
        refund: { method: 'CASH', amount: '1500', reference: null },
      }).expect(400);
      expect(reasonOf(wrongSplit.body)).toBe('RETURN_SPLIT_MISMATCH');
      expect(detailsOf(wrongSplit.body)).toEqual(['1443.04']);

      // The rest of everything brings back exactly what was paid.
      await giveBack(cashier, {
        saleId: sale.id,
        lines: [
          { saleLineId: lineOf(sale, black), quantity: 1 },
          { saleLineId: lineOf(sale, blue), quantity: 1 },
        ],
        refund: { method: 'BKASH', amount: '2356.96', reference: 'TX1' },
      }).expect(200);
      const after = saleSchema.parse((await call('get', `sales/${sale.id}`, cashier)).body);
      expect(after.returns.map((back) => back.value)).toEqual(['1443.04', '2356.96']);
      expect(after.lines.map((line) => line.returned)).toEqual([
        { quantity: 2, value: '2886.08' },
        { quantity: 1, value: '913.92' },
      ]);
    });

    it('takes goods back at another store, into that store’s stock and drawer', async () => {
      await openShift();
      const sale = await sell();
      const theirs = await openShift(otherStore, s2);
      await giveBack(otherStore, {
        saleId: sale.id,
        locationId: s2,
        lines: [{ saleLineId: lineOf(sale, blue), quantity: 1 }],
        refund: { method: 'CASH', amount: '913.92', reference: null },
      }).expect(200);
      expect(await stockAt(blue, s2)).toBe(1);
      expect(await stockAt(blue, s1)).toBe(9);
      expect((await readShiftAs(otherStore, theirs.id)).refunded).toBe('913.92');

      // A store where the person may not take returns is refused.
      await giveBack(otherStore, {
        saleId: sale.id,
        lines: [{ saleLineId: lineOf(sale, black), quantity: 1 }],
        exchange: '1443.04',
      }).expect(403);
    });

    it('refuses a cash refund the drawer cannot pay', async () => {
      await openShift(cashier, s1, '0');
      const sale = await sell(cashier, {
        payments: [{ method: 'CARD', amount: '3800', reference: null }],
      });
      const short = await giveBack(cashier, {
        saleId: sale.id,
        lines: [{ saleLineId: lineOf(sale, blue), quantity: 1 }],
        refund: { method: 'CASH', amount: '913.92', reference: null },
      }).expect(409);
      expect(reasonOf(short.body)).toBe('NOT_ENOUGH_CASH');
      expect(await stockAt(blue)).toBe(9);
    });

    it('takes a credit sale’s return off what the customer owes', async () => {
      await openShift();
      const customer = await addCustomer(cashier, '01711111111');
      const sale = await sell(cashier, {
        customerId: customer.id,
        payments: [
          { method: 'CASH', amount: '800', reference: null },
          { method: 'CREDIT', amount: '3000', reference: null },
        ],
      });
      expect(await balanceOf(customer.id)).toBe('3000.00');

      const tooMuch = await giveBack(cashier, {
        saleId: sale.id,
        lines: [
          { saleLineId: lineOf(sale, black), quantity: 2 },
          { saleLineId: lineOf(sale, blue), quantity: 1 },
        ],
        toAccount: '3800',
      }).expect(409);
      expect(reasonOf(tooMuch.body)).toBe('RETURN_MORE_THAN_OWED');
      expect(detailsOf(tooMuch.body)).toEqual(['3000.00']);

      await giveBack(cashier, {
        saleId: sale.id,
        lines: [{ saleLineId: lineOf(sale, blue), quantity: 1 }],
        toAccount: '913.92',
      }).expect(200);
      expect(await balanceOf(customer.id)).toBe('2086.08');
      const ledger = customerLedgerPageSchema.parse(
        (await call('get', `customers/${customer.id}/ledger`, manager).expect(200)).body,
      );
      expect(ledger.items[0]).toMatchObject({ kind: 'RETURN', amount: '-913.92' });
      expect(ledger.items[0]?.return?.number).toBe('RET-00001');

      // A sale with no customer has no account to take it off.
      const anonymous = await sell();
      const noAccount = await giveBack(cashier, {
        saleId: anonymous.id,
        lines: [{ saleLineId: lineOf(anonymous, blue), quantity: 1 }],
        toAccount: '913.92',
      }).expect(400);
      expect(reasonOf(noAccount.body)).toBe('RETURN_NO_CUSTOMER');
    });
  });

  describe('exchanges', () => {
    it('keeps the worth on a slip that pays for other goods, once', async () => {
      await openShift();
      const sale = await sell();
      const slip = saleReturnSchema.parse(
        (
          await giveBack(cashier, {
            saleId: sale.id,
            lines: [{ saleLineId: lineOf(sale, black), quantity: 1 }],
            exchange: '1443.04',
          }).expect(200)
        ).body,
      );
      const found = saleReturnSchema.parse(
        (
          await call('get', 'sale-returns/slip', otherStore)
            .query({ number: 'ret-00001' })
            .expect(200)
        ).body,
      );
      expect(found.exchangeLeft).toBe('1443.04');

      // A blue at 950 from the slip; the slip keeps 493.04.
      const exchangeSale = (amount: string, extra: object[] = []) =>
        call('post', 'sales', cashier).send({
          idempotencyKey: randomUUID(),
          locationId: s1,
          lines: [{ variantId: blue, quantity: 1, discount: '0' }],
          billDiscount: '0',
          payments: [{ method: 'EXCHANGE', amount, reference: null, returnId: slip.id }, ...extra],
          cashTendered: null,
          expectedTotal: '950',
          note: null,
        });
      const paid = saleSchema.parse((await exchangeSale('950').expect(200)).body);
      expect(paid.payments[0]).toMatchObject({ method: 'EXCHANGE', returnNumber: 'RET-00001' });
      const left = saleReturnSchema.parse(
        (await call('get', `sale-returns/${slip.id}`, cashier).expect(200)).body,
      );
      expect(left.exchangeLeft).toBe('493.04');

      const overspent = await exchangeSale('500', [
        { method: 'CASH', amount: '450', reference: null },
      ]).expect(409);
      expect(reasonOf(overspent.body)).toBe('EXCHANGE_SLIP_SHORT');
      expect(detailsOf(overspent.body)).toEqual(['493.04']);

      // Voiding the sale it paid for gives the slip its value back.
      await setPin(manager);
      await call('post', `sales/${paid.id}/void`, cashier)
        .send({ reason: 'Wrong colour', approval: { username: 'manager', pin: '2468' } })
        .expect(200);
      const restored = saleReturnSchema.parse(
        (await call('get', `sale-returns/${slip.id}`, cashier).expect(200)).body,
      );
      expect(restored.exchangeLeft).toBe('1443.04');
    });
  });

  describe('a named customer’s slip', () => {
    it('pays only for that customer’s sale', async () => {
      await openShift();
      const owner = await addCustomer(cashier, '01711000001');
      const stranger = await addCustomer(cashier, '01711000002');
      const sale = await sell(cashier, { customerId: owner.id });
      const slip = saleReturnSchema.parse(
        (
          await giveBack(cashier, {
            saleId: sale.id,
            lines: [{ saleLineId: lineOf(sale, black), quantity: 1 }],
            exchange: '1443.04',
          }).expect(200)
        ).body,
      );
      const spend = (customerId: string | null) =>
        call('post', 'sales', cashier).send({
          idempotencyKey: randomUUID(),
          locationId: s1,
          customerId,
          lines: [{ variantId: blue, quantity: 1, discount: '0' }],
          billDiscount: '0',
          payments: [{ method: 'EXCHANGE', amount: '950', reference: null, returnId: slip.id }],
          cashTendered: null,
          expectedTotal: '950',
          note: null,
        });

      expect(reasonOf((await spend(null).expect(409)).body)).toBe('EXCHANGE_SLIP_OTHER_CUSTOMER');
      expect(reasonOf((await spend(stranger.id).expect(409)).body)).toBe(
        'EXCHANGE_SLIP_OTHER_CUSTOMER',
      );
      await spend(owner.id).expect(200);
    });
  });

  describe('approval PINs', () => {
    it('checks no more than five guesses at once, then locks', async () => {
      await setPin(manager);
      await openShift();
      const sale = await sell();
      const guess = (pin: string) =>
        call('post', `sales/${sale.id}/void`, cashier).send({
          reason: 'Guessing',
          approval: { username: 'manager', pin },
        });

      // Twelve wrong guesses sent together: only five are ever checked.
      const answers = await Promise.all(
        Array.from({ length: 12 }, (_, index) => guess(String(1000 + index))),
      );
      const reasons = answers.map((answer) => reasonOf(answer.body));
      expect(reasons.filter((reason) => reason === 'APPROVAL_INVALID')).toHaveLength(5);
      expect(reasons.filter((reason) => reason === 'APPROVAL_LOCKED')).toHaveLength(7);

      // Locked: even the right PIN is refused until the lock ends.
      expect(reasonOf((await guess('2468').expect(429)).body)).toBe('APPROVAL_LOCKED');
      await context.prisma.user.updateMany({
        where: { username: 'manager' },
        data: { pinLockedUntil: new Date(Date.now() - 1000) },
      });
      await guess('2468').expect(200);
      const row = await context.prisma.user.findUniqueOrThrow({ where: { username: 'manager' } });
      expect(row).toMatchObject({ pinFailedCount: 0, pinLockedUntil: null });
    });
  });

  describe('late returns', () => {
    const makeOld = async (saleId: string) => {
      await context.prisma.setting.upsert({
        where: { key: 'sales.rules' },
        update: { value: { receiptFooter: '', cashAlert: null, returnDays: 7 } },
        create: {
          key: 'sales.rules',
          value: { receiptFooter: '', cashAlert: null, returnDays: 7 },
        },
      });
      await context.prisma.sale.update({
        where: { id: saleId },
        data: { createdAt: new Date(Date.now() - 10 * 86_400_000) },
      });
    };

    it('needs a reason and a manager after the days allowed', async () => {
      await openShift();
      const sale = await sell();
      await makeOld(sale.id);
      const read = saleSchema.parse((await call('get', `sales/${sale.id}`, cashier)).body);
      expect(read.age).toEqual({ days: 10, lateForReturn: true });
      const back = (cookie: string, body: object) =>
        giveBack(cookie, {
          saleId: sale.id,
          lines: [{ saleLineId: lineOf(sale, blue), quantity: 1 }],
          exchange: '913.92',
          ...body,
        });

      expect(reasonOf((await back(cashier, {}).expect(400)).body)).toBe('RETURN_REASON_REQUIRED');
      const late = await back(cashier, { reason: 'Strap broke' }).expect(403);
      expect(reasonOf(late.body)).toBe('RETURN_LATE');
      expect(detailsOf(late.body)).toEqual(['7']);

      await setPin(manager);
      const approved = saleReturnSchema.parse(
        (
          await back(cashier, {
            reason: 'Strap broke',
            approval: { username: 'manager', pin: '2468' },
          }).expect(200)
        ).body,
      );
      expect(approved).toMatchObject({ late: true, reason: 'Strap broke' });
      expect(approved.approvedBy?.fullName).toBe('Test manager');

      // A manager may do it alone, with a reason.
      await openShift(manager);
      await giveBack(manager, {
        saleId: sale.id,
        lines: [{ saleLineId: lineOf(sale, black), quantity: 1 }],
        exchange: '1443.04',
        reason: 'Zip stuck',
      }).expect(200);
    });
  });

  describe('voiding a sale', () => {
    it('needs a manager other than the seller, and undoes stock, cash and credit', async () => {
      const shift = await openShift();
      const customer = await addCustomer(cashier, '01722222222');
      const sale = await sell(cashier, {
        customerId: customer.id,
        payments: [
          { method: 'CASH', amount: '1800', reference: null },
          { method: 'CREDIT', amount: '2000', reference: null },
        ],
      });
      expect(await stockAt(black)).toBe(8);

      const alone = await call('post', `sales/${sale.id}/void`, cashier)
        .send({ reason: 'Wrong items' })
        .expect(403);
      expect(reasonOf(alone.body)).toBe('VOID_NEEDS_APPROVAL');
      await setPin(cashier, '1357');
      const ownPin = await call('post', `sales/${sale.id}/void`, cashier)
        .send({ reason: 'Wrong items', approval: { username: 'cashier', pin: '1357' } })
        .expect(403);
      expect(reasonOf(ownPin.body)).toBe('CANNOT_DECIDE_OWN');

      const voided = saleSchema.parse(
        (
          await call('post', `sales/${sale.id}/void`, manager)
            .send({ reason: 'Wrong items' })
            .expect(200)
        ).body,
      );
      expect(voided.status).toBe('VOIDED');
      expect(voided.voided).toMatchObject({
        reason: 'Wrong items',
        by: { fullName: 'Test manager' },
      });
      expect(await stockAt(black)).toBe(10);
      expect(await stockAt(blue)).toBe(10);
      expect(await balanceOf(customer.id)).toBe('0.00');
      expect((await readShift(shift.id)).expectedCash).toBe('1000.00');

      const again = await call('post', `sales/${sale.id}/void`, manager)
        .send({ reason: 'Again' })
        .expect(409);
      expect(reasonOf(again.body)).toBe('SALE_ALREADY_VOIDED');
    });

    it('refuses a sale with returns, or whose shift is closed', async () => {
      const shift = await openShift();
      const returned = await sell();
      await giveBack(cashier, {
        saleId: returned.id,
        lines: [{ saleLineId: lineOf(returned, blue), quantity: 1 }],
        exchange: '913.92',
      }).expect(200);
      const withReturns = await call('post', `sales/${returned.id}/void`, manager)
        .send({ reason: 'Mistake' })
        .expect(409);
      expect(reasonOf(withReturns.body)).toBe('SALE_HAS_RETURNS');

      const closed = await sell();
      const expected = (await readShift(shift.id)).expectedCash;
      await call('post', `shifts/${shift.id}/close`, cashier)
        .send({ countedCash: expected, note: null })
        .expect(200);
      const late = await call('post', `sales/${closed.id}/void`, manager)
        .send({ reason: 'Mistake' })
        .expect(409);
      expect(reasonOf(late.body)).toBe('SALE_SHIFT_CLOSED');
    });
  });

  describe('voiding a customer’s payment', () => {
    it('makes it owed again, done by someone other than the receiver', async () => {
      await openShift();
      const customer = await addCustomer(manager, '01733333333', '2000');
      const paid = customerPaymentSchema.parse(
        (
          await call('post', `customers/${customer.id}/payments`, cashier)
            .send({
              idempotencyKey: randomUUID(),
              locationId: s1,
              method: 'BKASH',
              amount: '500',
              reference: 'BK1',
              note: null,
            })
            .expect(200)
        ).body,
      );
      expect(await balanceOf(customer.id)).toBe('1500.00');

      await call('post', `customers/payments/${paid.id}/void`, cashier)
        .send({ reason: 'Typed twice' })
        .expect(403);
      const voided = customerPaymentSchema.parse(
        (
          await call('post', `customers/payments/${paid.id}/void`, manager)
            .send({ reason: 'Typed twice' })
            .expect(200)
        ).body,
      );
      expect(voided.voided).toMatchObject({
        reason: 'Typed twice',
        by: { fullName: 'Test manager' },
      });
      expect(await balanceOf(customer.id)).toBe('2000.00');
      const read = customerSchema.parse(
        (await call('get', `customers/${customer.id}`, manager).expect(200)).body,
      );
      expect(read.paidTotal).toBe('0.00');
      const again = await call('post', `customers/payments/${paid.id}/void`, manager)
        .send({ reason: 'Again' })
        .expect(409);
      expect(reasonOf(again.body)).toBe('PAYMENT_ALREADY_VOIDED');
    });
  });

  describe('merging customers', () => {
    it('moves the balance and purchases, and switches the duplicate off', async () => {
      await openShift();
      const keep = await addCustomer(manager, '01744444444', '300');
      const duplicate = await addCustomer(manager, '01755555555', '700');
      await sell(cashier, { customerId: duplicate.id });

      await call('post', `customers/${keep.id}/merge`, manager)
        .send({ fromId: duplicate.id })
        .expect(403);
      const same = await call('post', `customers/${keep.id}/merge`, boss)
        .send({ fromId: keep.id })
        .expect(400);
      expect(reasonOf(same.body)).toBe('MERGE_SAME');

      const merged = customerSchema.parse(
        (
          await call('post', `customers/${keep.id}/merge`, boss)
            .send({ fromId: duplicate.id })
            .expect(200)
        ).body,
      );
      expect(merged).toMatchObject({
        balance: '1000.00',
        purchases: { count: 1, total: '3800.00' },
      });
      const old = customerSchema.parse(
        (await call('get', `customers/${duplicate.id}`, boss).expect(200)).body,
      );
      expect(old).toMatchObject({ isActive: false, balance: '0.00', mergedInto: { id: keep.id } });
      const ledger = customerLedgerPageSchema.parse(
        (await call('get', `customers/${keep.id}/ledger`, boss).expect(200)).body,
      );
      expect(ledger.items[0]).toMatchObject({ kind: 'MERGE', amount: '700.00' });
      expect(ledger.items[0]?.other?.id).toBe(duplicate.id);

      const twice = await call('post', `customers/${keep.id}/merge`, boss)
        .send({ fromId: duplicate.id })
        .expect(409);
      expect(reasonOf(twice.body)).toBe('MERGE_ALREADY');
    });
  });

  it('shows returns and refunds in the day summary', async () => {
    await openShift();
    const sale = await sell();
    await giveBack(cashier, {
      saleId: sale.id,
      lines: [{ saleLineId: lineOf(sale, blue), quantity: 1 }],
      refund: { method: 'CASH', amount: '913.92', reference: null },
    }).expect(200);
    const today = new Date(Date.now() + 6 * 3_600_000).toISOString().slice(0, 10);
    const day = daySummarySchema.parse(
      (await call('get', 'sales/day', boss).query({ date: today }).expect(200)).body,
    );
    expect(day.totals.returns).toEqual({ count: 1, value: '913.92' });
    expect(day.totals.refunded).toEqual([{ method: 'CASH', amount: '913.92' }]);
  });

  async function readShiftAs(cookie: string, id: string) {
    return shiftSchema.parse((await call('get', `shifts/${id}`, cookie).expect(200)).body);
  }
});
