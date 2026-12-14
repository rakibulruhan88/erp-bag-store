import {
  apiErrorSchema,
  approvalRequestListSchema,
  approvalRequestSchema,
  PERMISSIONS,
  saleReturnSchema,
  saleSchema,
  type Permission,
} from '@bag-erp/shared';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { InventoryService } from '../src/modules/inventory/inventory.service.js';
import { createLocation, signIn } from './support/actors.js';
import { createTestApp, createUser, resetDatabase, type TestApp } from './support/app.js';

const P = PERMISSIONS;
const SELLER: Permission[] = [
  P.SALE_CREATE,
  P.SALE_VIEW,
  P.STOCK_VIEW,
  P.DISCOUNT_GIVE,
  P.SALE_RETURN,
];

/**
 * A cashier asks the admin, who is elsewhere, to approve a cart; the admin
 * approves on their own screen; the cashier completes the sale with it.
 */
describe('Approval from a manager elsewhere', () => {
  let context: TestApp;
  let s1: string;
  let s2: string;
  let black: string;
  let cashier: string;
  let otherCashier: string;
  let admin: string;
  let storeTwoManager: string;
  const http = () => request(context.app.getHttpServer());
  const reasonOf = (body: unknown) => apiErrorSchema.parse(body).reason;
  const call = (method: 'get' | 'post', path: string, cookie: string) =>
    http()[method](`/api/v1/${path}`).set('Cookie', cookie);

  /** Two black bags at 1500 with 400 off the bill: past the cashier's 200. */
  const cart = (body: object = {}) => ({
    idempotencyKey: randomUUID(),
    locationId: s1,
    lines: [{ variantId: black, quantity: 2, discount: '0' }],
    billDiscount: '400',
    payments: [{ method: 'CASH', amount: '2600', reference: null }],
    cashTendered: null,
    expectedTotal: '2600',
    note: null,
    ...body,
  });
  const ask = (body: object = cart(), cookie = cashier) =>
    call('post', 'approval-requests/sale', cookie).send(body);
  const decide = (id: string, approve: boolean, cookie = admin) =>
    call('post', `approval-requests/${id}/decide`, cookie).send({ approve, note: null });
  const openShift = (cookie = cashier, locationId = s1) =>
    call('post', 'shifts', cookie).send({ locationId, openingCash: '0' }).expect(200);

  beforeAll(async () => {
    context = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(context.prisma);
    s1 = (await createLocation(context.prisma, 'S1')).id;
    s2 = (await createLocation(context.prisma, 'S2')).id;
    const category = await context.prisma.category.create({ data: { name: 'Backpack' } });
    const colour = await context.prisma.attributeValue.create({
      data: { kind: 'COLOR', name: 'Black' },
    });
    const product = await context.prisma.product.create({
      data: {
        code: 'P00001',
        name: 'School Bag',
        categoryId: category.id,
        variants: {
          create: [{ position: 1, sku: 'P00001-01', retailPrice: 1500, colorId: colour.id }],
        },
      },
      include: { variants: true },
    });
    black = product.variants[0]?.id ?? '';
    await context.app.get(InventoryService).post(context.prisma, {
      kind: 'OPENING',
      lines: [{ locationId: s1, variantId: black, quantity: 20, unitCost: null }],
      actorId: null,
    });
    for (const [username, locationId] of [
      ['cashier', s1],
      ['other', s1],
    ] as const) {
      await createUser(context.prisma, {
        username,
        permissions: SELLER,
        locationId,
        roleKey: 'cashier',
      });
    }
    await context.prisma.role.update({
      where: { key: 'cashier' },
      data: { maxDiscountPercent: 5, maxDiscountAmount: 200 },
    });
    cashier = await signIn(context.app, 'cashier');
    otherCashier = await signIn(context.app, 'other');
    await createUser(context.prisma, {
      username: 'admin',
      permissions: [...SELLER, P.SALE_RETURN_LATE, P.CREDIT_OVER_LIMIT],
      locationId: null,
    });
    admin = await signIn(context.app, 'admin');
    await createUser(context.prisma, {
      username: 'manager2',
      permissions: [...SELLER, P.SALE_RETURN_LATE],
      locationId: s2,
    });
    storeTwoManager = await signIn(context.app, 'manager2');
  });

  afterAll(async () => {
    await context.app.close();
  });

  it('approves one exact cart, once, and the sale names the approver', async () => {
    await openShift();
    const body = cart();
    const asked = approvalRequestSchema.parse((await ask(body).expect(200)).body);
    expect(asked).toMatchObject({
      status: 'PENDING',
      kind: 'SALE',
      summary: { needs: ['DISCOUNT'], gross: '3000.00', discount: '400.00', total: '2600.00' },
    });
    expect(asked.summary.lines[0]).toMatchObject({ name: 'School Bag · Black', quantity: 2 });

    // The admin sees it; a manager of another store and the other cashier do not.
    const waiting = approvalRequestListSchema.parse(
      (await call('get', 'approval-requests/pending', admin).expect(200)).body,
    );
    expect(waiting.items.map((item) => item.id)).toEqual([asked.id]);
    const elsewhere = approvalRequestListSchema.parse(
      (await call('get', 'approval-requests/pending', storeTwoManager).expect(200)).body,
    );
    expect(elsewhere.items).toEqual([]);
    await decide(asked.id, true, storeTwoManager).expect(404);
    await decide(asked.id, true, otherCashier).expect(404);

    const approved = approvalRequestSchema.parse((await decide(asked.id, true).expect(200)).body);
    expect(approved).toMatchObject({ status: 'APPROVED', decidedBy: { fullName: 'Test admin' } });
    // Not decided twice.
    expect(reasonOf((await decide(asked.id, false).expect(409)).body)).toBe(
      'APPROVAL_REQUEST_CLOSED',
    );

    // Only the asker may use it.
    const stolen = await call('post', 'sales', otherCashier)
      .send({ ...body, idempotencyKey: randomUUID(), approval: { requestId: asked.id } })
      .expect(409);
    expect(reasonOf(stolen.body)).toBe('APPROVAL_REQUEST_INVALID');

    const sale = saleSchema.parse(
      (
        await call('post', 'sales', cashier)
          .send({ ...body, approval: { requestId: asked.id } })
          .expect(200)
      ).body,
    );
    expect(sale.approvedBy?.fullName).toBe('Test admin');
    const used = await call('post', 'sales', cashier)
      .send({ ...body, idempotencyKey: randomUUID(), approval: { requestId: asked.id } })
      .expect(409);
    expect(reasonOf(used.body)).toBe('APPROVAL_REQUEST_USED');
  });

  it('refuses a changed cart, a declined or expired request, and keeps it if the sale fails', async () => {
    const asked = approvalRequestSchema.parse((await ask().expect(200)).body);
    await decide(asked.id, true).expect(200);

    // No shift open: the sale fails, and the approval is still there to use.
    await call('post', 'sales', cashier)
      .send(cart({ approval: { requestId: asked.id } }))
      .expect(409);
    expect(
      (await context.prisma.approvalRequest.findUniqueOrThrow({ where: { id: asked.id } })).status,
    ).toBe('APPROVED');
    await openShift();

    const changed = await call('post', 'sales', cashier)
      .send(
        cart({
          billDiscount: '500',
          payments: [{ method: 'CASH', amount: '2500', reference: null }],
          expectedTotal: '2500',
          approval: { requestId: asked.id },
        }),
      )
      .expect(409);
    expect(reasonOf(changed.body)).toBe('APPROVAL_REQUEST_CHANGED');

    await context.prisma.approvalRequest.update({
      where: { id: asked.id },
      data: { decidedAt: new Date(Date.now() - 16 * 60_000) },
    });
    const late = await call('post', 'sales', cashier)
      .send(cart({ approval: { requestId: asked.id } }))
      .expect(409);
    expect(reasonOf(late.body)).toBe('APPROVAL_REQUEST_EXPIRED');

    const again = approvalRequestSchema.parse((await ask().expect(200)).body);
    await decide(again.id, false).expect(200);
    const declined = await call('post', 'sales', cashier)
      .send(cart({ approval: { requestId: again.id } }))
      .expect(409);
    expect(reasonOf(declined.body)).toBe('APPROVAL_REQUEST_NOT_APPROVED');
  });

  it('is not asked for what the cashier may do alone', async () => {
    const small = cart({
      billDiscount: '100',
      payments: [{ method: 'CASH', amount: '2900', reference: null }],
      expectedTotal: '2900',
    });
    expect(reasonOf((await ask(small).expect(400)).body)).toBe('APPROVAL_NOT_NEEDED');
  });

  it('approves a late return from elsewhere', async () => {
    await openShift();
    const sale = saleSchema.parse(
      (
        await call('post', 'sales', cashier)
          .send(
            cart({
              billDiscount: '0',
              payments: [{ method: 'CASH', amount: '3000', reference: null }],
              expectedTotal: '3000',
            }),
          )
          .expect(200)
      ).body,
    );
    await context.prisma.setting.create({
      data: { key: 'sales.rules', value: { receiptFooter: '', cashAlert: null, returnDays: 7 } },
    });
    await context.prisma.sale.update({
      where: { id: sale.id },
      data: { createdAt: new Date(Date.now() - 10 * 86_400_000) },
    });
    const back = {
      idempotencyKey: randomUUID(),
      locationId: s1,
      saleId: sale.id,
      lines: [{ saleLineId: sale.lines[0]?.saleLineId ?? '', quantity: 1 }],
      toAccount: '0',
      refund: null,
      exchange: '1500',
      reason: 'Strap broke',
    };
    const asked = approvalRequestSchema.parse(
      (await call('post', 'approval-requests/return', cashier).send(back).expect(200)).body,
    );
    expect(asked.summary).toMatchObject({
      needs: ['LATE_RETURN'],
      saleNumber: sale.number,
      saleAgeDays: 10,
      reason: 'Strap broke',
    });
    await decide(asked.id, true).expect(200);
    const taken = saleReturnSchema.parse(
      (
        await call('post', 'sale-returns', cashier)
          .send({ ...back, approval: { requestId: asked.id } })
          .expect(200)
      ).body,
    );
    expect(taken).toMatchObject({ late: true, approvedBy: { fullName: 'Test admin' } });
  });
});
