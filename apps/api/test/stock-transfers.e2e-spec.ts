import {
  apiErrorSchema,
  authUserSchema,
  PERMISSIONS,
  stockTransferPageSchema,
  stockTransferSchema,
  stockValueSchema,
  transferActionCountSchema,
  type Permission,
  type TransferEvent,
} from '@bag-erp/shared';
import request from 'supertest';
import { InventoryService } from '../src/modules/inventory/inventory.service.js';
import { TransferEventsService } from '../src/modules/stock-transfers/transfer-events.service.js';
import { createLocation, signIn, signInWithMfa } from './support/actors.js';
import { createTestApp, createUser, resetDatabase, type TestApp } from './support/app.js';

const {
  TRANSFER_VIEW,
  TRANSFER_REQUEST,
  TRANSFER_APPROVE,
  TRANSFER_SEND,
  TRANSFER_RECEIVE,
  STOCK_VIEW,
  STOCK_APPROVE,
  COST_VIEW,
} = PERMISSIONS;
const FLOOR: Permission[] = [
  STOCK_VIEW,
  TRANSFER_VIEW,
  TRANSFER_REQUEST,
  TRANSFER_SEND,
  TRANSFER_RECEIVE,
];

describe('Stock transfers', () => {
  let context: TestApp;
  const http = () => request(context.app.getHttpServer());
  const reasonOf = (body: unknown) => apiErrorSchema.parse(body).reason;

  let wh: string;
  let s1: string;
  let s2: string;
  let black: string;
  let blue: string;
  let head: string;
  let keeper: string;
  let cashier1: string;
  let cashier2: string;
  let otherCashier1: string;
  let manager1: string;

  const user = async (
    username: string,
    permissions: Permission[],
    locationId: string | null,
    mfa = false,
  ) => {
    await createUser(context.prisma, { username, permissions, locationId });
    return mfa ? signInWithMfa(context.app, username) : signIn(context.app, username);
  };
  const call = (method: 'get' | 'post', path: string, cookie: string) =>
    http()[method](`/api/v1/${path}`).set('Cookie', cookie);
  const stockAt = async (variantId: string, locationId: string) =>
    (
      await context.prisma.stockLevel.findUnique({
        where: { locationId_variantId: { locationId, variantId } },
      })
    )?.qtyOnHand ?? 0;
  const ask = (cookie: string, body: object) =>
    call('post', 'stock-transfers', cookie).send({ note: null, ...body });
  const transfer = (body: unknown) => stockTransferSchema.parse(body);
  const act = (cookie: string, id: string, step: string, body: object = {}) =>
    call('post', `stock-transfers/${id}/${step}`, cookie).send(body);
  const count = async (cookie: string) =>
    transferActionCountSchema.parse(
      (await call('get', 'stock-transfers/action-count', cookie).expect(200)).body,
    ).count;

  beforeAll(async () => {
    context = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(context.prisma);
    wh = (await createLocation(context.prisma, 'WH', 'WAREHOUSE')).id;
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
            retailPrice: 1500,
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
          { locationId: wh, variantId: black, quantity: 20, unitCost: null },
          { locationId: s2, variantId: black, quantity: 3, unitCost: null },
          { locationId: s2, variantId: blue, quantity: 2, unitCost: null },
        ],
        actorId: null,
      }),
    );
    await context.prisma.productVariant.update({ where: { id: black }, data: { avgCost: 900 } });

    head = await user('head', [...FLOOR, TRANSFER_APPROVE, STOCK_APPROVE, COST_VIEW], null, true);
    keeper = await user('keeper', FLOOR, wh);
    cashier1 = await user('cashier1', FLOOR, s1);
    otherCashier1 = await user('cashier1b', FLOOR, s1);
    cashier2 = await user('cashier2', FLOOR, s2);
    manager1 = await user('manager1', [STOCK_VIEW, TRANSFER_VIEW, STOCK_APPROVE], s1, true);
  });

  afterAll(async () => {
    await context.app.close();
  });

  describe('instant, store to store', () => {
    it('is asked for, handed over and counted in, with no approval', async () => {
      const asked = transfer(
        (
          await ask(cashier1, {
            kind: 'INSTANT',
            fromLocationId: s2,
            toLocationId: s1,
            lines: [{ variantId: black, quantity: 1 }],
          }).expect(200)
        ).body,
      );
      expect(asked).toMatchObject({ status: 'REQUESTED', number: 'TRF-00001', units: 1 });
      expect(asked.lines[0]).toMatchObject({ availableAtSource: 3 });
      expect(await count(cashier2)).toBe(1);
      expect(await count(cashier1)).toBe(0);

      const sent = transfer(
        (
          await act(cashier2, asked.id, 'dispatch', {
            lines: [{ variantId: black, quantity: 1 }],
          }).expect(200)
        ).body,
      );
      expect(sent.status).toBe('DISPATCHED');
      expect(await stockAt(black, s2)).toBe(2);
      expect(await stockAt(black, s1)).toBe(0);
      expect(await count(cashier1)).toBe(1);

      const received = transfer(
        (
          await act(cashier1, asked.id, 'receive', {
            lines: [{ variantId: black, quantity: 1 }],
            note: null,
          }).expect(200)
        ).body,
      );
      expect(received).toMatchObject({ status: 'RECEIVED', discrepancy: 'NONE' });
      expect(await stockAt(black, s1)).toBe(1);
      expect(await count(cashier1)).toBe(0);
      const kinds = await context.prisma.stockMovement.findMany({
        where: { referenceId: asked.id },
        select: { kind: true, quantity: true },
        orderBy: { createdAt: 'asc' },
      });
      expect(kinds).toEqual([
        { kind: 'TRANSFER_OUT', quantity: -1 },
        { kind: 'TRANSFER_IN', quantity: 1 },
      ]);
    });

    it('is asked for only by the store where the customer waits', async () => {
      const response = await ask(cashier1, {
        kind: 'INSTANT',
        fromLocationId: s1,
        toLocationId: s2,
        lines: [{ variantId: black, quantity: 1 }],
      }).expect(403);
      expect(reasonOf(response.body)).toBe('PERMISSION_DENIED');
      const toWarehouse = await ask(head, {
        kind: 'INSTANT',
        fromLocationId: s2,
        toLocationId: wh,
        lines: [{ variantId: black, quantity: 1 }],
      }).expect(400);
      expect(reasonOf(toWarehouse.body)).toBe('INSTANT_TO_STORE_ONLY');
    });

    it('is handed over only by the store that has the goods', async () => {
      const asked = transfer(
        (
          await ask(cashier1, {
            kind: 'INSTANT',
            fromLocationId: s2,
            toLocationId: s1,
            lines: [{ variantId: black, quantity: 1 }],
          }).expect(200)
        ).body,
      );
      const response = await act(otherCashier1, asked.id, 'dispatch', {
        lines: [{ variantId: black, quantity: 1 }],
      }).expect(403);
      expect(reasonOf(response.body)).toBe('PERMISSION_DENIED');
      expect(
        transfer((await call('get', `stock-transfers/${asked.id}`, cashier2).expect(200)).body).can,
      ).toMatchObject({ dispatch: true, receive: false, approve: false });
    });

    it('cannot send more than the store has, or more than was asked', async () => {
      const asked = transfer(
        (
          await ask(cashier1, {
            kind: 'INSTANT',
            fromLocationId: s2,
            toLocationId: s1,
            lines: [{ variantId: blue, quantity: 5 }],
          }).expect(200)
        ).body,
      );
      const short = await act(cashier2, asked.id, 'dispatch', {
        lines: [{ variantId: blue, quantity: 5 }],
      }).expect(409);
      expect(reasonOf(short.body)).toBe('INSUFFICIENT_STOCK');
      const over = await act(cashier2, asked.id, 'dispatch', {
        lines: [{ variantId: blue, quantity: 6 }],
      }).expect(400);
      expect(reasonOf(over.body)).toBe('OVER_REQUESTED');
      const missing = await act(cashier2, asked.id, 'dispatch', {
        lines: [{ variantId: black, quantity: 1 }],
      }).expect(400);
      expect(reasonOf(missing.body)).toBe('LINES_MISMATCH');
      const none = await act(cashier2, asked.id, 'dispatch', {
        lines: [{ variantId: blue, quantity: 0 }],
      }).expect(400);
      expect(reasonOf(none.body)).toBe('NOTHING_SENT');
      // Sending what there is: 2 of the 5.
      await act(cashier2, asked.id, 'dispatch', {
        lines: [{ variantId: blue, quantity: 2 }],
      }).expect(200);
      expect(await stockAt(blue, s2)).toBe(0);
    });

    it('can be declined by the asked store before anything is sent, never after', async () => {
      const asked = transfer(
        (
          await ask(cashier1, {
            kind: 'INSTANT',
            fromLocationId: s2,
            toLocationId: s1,
            lines: [{ variantId: black, quantity: 1 }],
          }).expect(200)
        ).body,
      );
      const declined = transfer(
        (await act(cashier2, asked.id, 'cancel', { reason: 'Last one is damaged' }).expect(200))
          .body,
      );
      expect(declined.status).toBe('CANCELLED');
      expect(declined.cancelled?.reason).toBe('Last one is damaged');
      const again = await act(cashier2, asked.id, 'dispatch', {
        lines: [{ variantId: black, quantity: 1 }],
      }).expect(409);
      expect(reasonOf(again.body)).toBe('TRANSFER_STATE');

      const second = transfer(
        (
          await ask(cashier1, {
            kind: 'INSTANT',
            fromLocationId: s2,
            toLocationId: s1,
            lines: [{ variantId: black, quantity: 1 }],
          }).expect(200)
        ).body,
      );
      await act(cashier2, second.id, 'dispatch', {
        lines: [{ variantId: black, quantity: 1 }],
      }).expect(200);
      const late = await act(cashier1, second.id, 'cancel', { reason: 'Customer left' }).expect(
        409,
      );
      expect(reasonOf(late.body)).toBe('TRANSFER_STATE');
    });

    it('sends only once when two people hand it over together', async () => {
      const asked = transfer(
        (
          await ask(cashier1, {
            kind: 'INSTANT',
            fromLocationId: s2,
            toLocationId: s1,
            lines: [{ variantId: black, quantity: 1 }],
          }).expect(200)
        ).body,
      );
      const second2 = await user('cashier2b', FLOOR, s2);
      const results = await Promise.all(
        [cashier2, second2].map((cookie) =>
          act(cookie, asked.id, 'dispatch', { lines: [{ variantId: black, quantity: 1 }] }),
        ),
      );
      expect(results.map((result) => result.status).sort((a, b) => a - b)).toEqual([200, 409]);
      expect(await stockAt(black, s2)).toBe(2);
    });

    it('tells the asked store at once, and the asker when it is sent', async () => {
      const events = context.app.get(TransferEventsService);
      const me = async (cookie: string) =>
        authUserSchema.parse((await call('get', 'auth/me', cookie).expect(200)).body);
      const seen = {
        store2: [] as TransferEvent[],
        asker: [] as TransferEvent[],
        store1: [] as TransferEvent[],
      };
      const subscriptions = [
        events.for(await me(cashier2)).subscribe((event) => seen.store2.push(event)),
        events.for(await me(cashier1)).subscribe((event) => seen.asker.push(event)),
        events.for(await me(otherCashier1)).subscribe((event) => seen.store1.push(event)),
      ];
      try {
        const asked = transfer(
          (
            await ask(cashier1, {
              kind: 'INSTANT',
              fromLocationId: s2,
              toLocationId: s1,
              lines: [{ variantId: black, quantity: 1 }],
            }).expect(200)
          ).body,
        );
        // The asker made the change and needs no notice of it.
        expect(seen.store2.map((event) => event.status)).toEqual(['REQUESTED']);
        expect(seen.store2[0]).toMatchObject({
          number: 'TRF-00001',
          firstItem: 'School Bag',
          units: 1,
        });
        expect(seen.asker).toEqual([]);
        expect(seen.store1).toEqual([]);

        await act(cashier2, asked.id, 'dispatch', {
          lines: [{ variantId: black, quantity: 1 }],
        }).expect(200);
        expect(seen.asker.map((event) => event.status)).toEqual(['DISPATCHED']);
        expect(seen.store1.map((event) => event.status)).toEqual(['DISPATCHED']);
      } finally {
        subscriptions.forEach((subscription) => subscription.unsubscribe());
      }
    });
  });

  describe('standard, warehouse to store', () => {
    const askForTen = (cookie: string) =>
      ask(cookie, {
        kind: 'STANDARD',
        fromLocationId: wh,
        toLocationId: s1,
        lines: [{ variantId: black, quantity: 10 }],
      });

    it('waits for approval when the asker cannot approve', async () => {
      const asked = transfer((await askForTen(cashier1).expect(200)).body);
      expect(asked.status).toBe('REQUESTED');
      const early = await act(keeper, asked.id, 'dispatch', {
        lines: [{ variantId: black, quantity: 10 }],
      }).expect(409);
      expect(reasonOf(early.body)).toBe('TRANSFER_STATE');
      expect(await count(head)).toBe(1);
      const approved = transfer((await act(head, asked.id, 'approve').expect(200)).body);
      expect(approved.status).toBe('APPROVED');
      expect(approved.approved?.by?.fullName).toBe('Test head');
      expect(await count(keeper)).toBe(1);
    });

    it('is approved by asking, for whoever may approve', async () => {
      const asked = transfer((await askForTen(head).expect(200)).body);
      expect(asked.status).toBe('APPROVED');
      const own = await act(head, asked.id, 'approve').expect(409);
      expect(reasonOf(own.body)).toBe('TRANSFER_STATE');
    });

    it('may be asked for from either end', async () => {
      await askForTen(keeper).expect(200);
      const neither = await ask(cashier2, {
        kind: 'STANDARD',
        fromLocationId: wh,
        toLocationId: s1,
        lines: [{ variantId: black, quantity: 1 }],
      }).expect(403);
      expect(reasonOf(neither.body)).toBe('PERMISSION_DENIED');
    });

    it('counts goods on the way in no location, and values them', async () => {
      const asked = transfer((await askForTen(head).expect(200)).body);
      await act(keeper, asked.id, 'dispatch', {
        lines: [{ variantId: black, quantity: 10 }],
      }).expect(200);
      expect(await stockAt(black, wh)).toBe(10);
      expect(await stockAt(black, s1)).toBe(0);
      const value = stockValueSchema.parse(
        (await call('get', 'inventory/value', head).expect(200)).body,
      );
      expect(value.inTransit).toMatchObject({
        units: 10,
        costValue: '9000.00',
        retailValue: '15000.00',
      });
      const page = stockTransferPageSchema.parse(
        (await call('get', 'stock-transfers?view=transit', head).expect(200)).body,
      );
      expect(page.items.map((item) => item.id)).toEqual([asked.id]);
      const detail = transfer(
        (await call('get', `stock-transfers/${asked.id}`, head).expect(200)).body,
      );
      expect(detail.lines[0]?.unitCost).toBe('900.0000');
      const hidden = transfer(
        (await call('get', `stock-transfers/${asked.id}`, cashier1).expect(200)).body,
      );
      expect(hidden.lines[0]).not.toHaveProperty('unitCost');
    });

    it('is received by someone other than the sender', async () => {
      const asked = transfer((await askForTen(head).expect(200)).body);
      const both = await user('both', FLOOR, null);
      await act(both, asked.id, 'dispatch', { lines: [{ variantId: black, quantity: 10 }] }).expect(
        200,
      );
      const self = await act(both, asked.id, 'receive', {
        lines: [{ variantId: black, quantity: 10 }],
        note: null,
      }).expect(403);
      expect(reasonOf(self.body)).toBe('RECEIVER_IS_SENDER');
    });

    describe('when fewer arrive than were sent', () => {
      const sendTenReceiveSeven = async () => {
        const asked = transfer((await askForTen(head).expect(200)).body);
        await act(keeper, asked.id, 'dispatch', {
          lines: [{ variantId: black, quantity: 10 }],
        }).expect(200);
        const over = await act(cashier1, asked.id, 'receive', {
          lines: [{ variantId: black, quantity: 11 }],
          note: null,
        }).expect(400);
        expect(reasonOf(over.body)).toBe('OVER_DISPATCHED');
        const received = transfer(
          (
            await act(cashier1, asked.id, 'receive', {
              lines: [{ variantId: black, quantity: 7 }],
              note: 'Three missing from the carton',
            }).expect(200)
          ).body,
        );
        expect(received).toMatchObject({ status: 'RECEIVED', discrepancy: 'OPEN' });
        expect(await stockAt(black, s1)).toBe(7);
        expect(await count(manager1)).toBe(1);
        return asked.id;
      };

      it('a manager there puts the missing back at the source', async () => {
        const id = await sendTenReceiveSeven();
        const resolved = transfer(
          (
            await act(manager1, id, 'resolve', {
              resolution: 'BACK_TO_SOURCE',
              note: 'Left behind in the warehouse',
            }).expect(200)
          ).body,
        );
        expect(resolved).toMatchObject({ discrepancy: 'RESOLVED' });
        expect(resolved.resolved?.resolution).toBe('BACK_TO_SOURCE');
        expect(await stockAt(black, wh)).toBe(13);
        expect(await stockAt(black, s1)).toBe(7);
        expect(await count(manager1)).toBe(0);
        const again = await act(manager1, id, 'resolve', {
          resolution: 'WRITTEN_OFF',
          note: null,
        }).expect(409);
        expect(reasonOf(again.body)).toBe('TRANSFER_STATE');
      });

      it('or says they turned up after all', async () => {
        const id = await sendTenReceiveSeven();
        await act(manager1, id, 'resolve', {
          resolution: 'FOUND_AT_DESTINATION',
          note: null,
        }).expect(200);
        expect(await stockAt(black, s1)).toBe(10);
        expect(await stockAt(black, wh)).toBe(10);
      });

      it('or writes them off, moving no stock', async () => {
        const id = await sendTenReceiveSeven();
        await act(manager1, id, 'resolve', { resolution: 'WRITTEN_OFF', note: 'Lost' }).expect(200);
        expect(await stockAt(black, s1)).toBe(7);
        expect(await stockAt(black, wh)).toBe(10);
      });

      it('is not decided by whoever received the goods', async () => {
        const asked = transfer((await askForTen(head).expect(200)).body);
        await act(keeper, asked.id, 'dispatch', {
          lines: [{ variantId: black, quantity: 10 }],
        }).expect(200);
        await act(head, asked.id, 'receive', {
          lines: [{ variantId: black, quantity: 9 }],
          note: null,
        }).expect(200);
        const own = await act(head, asked.id, 'resolve', {
          resolution: 'WRITTEN_OFF',
          note: null,
        }).expect(403);
        expect(reasonOf(own.body)).toBe('CANNOT_DECIDE_OWN');
      });
    });
  });

  it('shows transfers only to the places involved', async () => {
    const asked = transfer(
      (
        await ask(head, {
          kind: 'STANDARD',
          fromLocationId: wh,
          toLocationId: s1,
          lines: [{ variantId: black, quantity: 1 }],
        }).expect(200)
      ).body,
    );
    await call('get', `stock-transfers/${asked.id}`, cashier2).expect(404);
    const page = stockTransferPageSchema.parse(
      (await call('get', 'stock-transfers', cashier2).expect(200)).body,
    );
    expect(page.meta.totalItems).toBe(0);
    const mine = stockTransferPageSchema.parse(
      (await call('get', 'stock-transfers', cashier1).expect(200)).body,
    );
    expect(mine.meta.totalItems).toBe(1);
  });

  it('records every step in the audit log', async () => {
    const asked = transfer(
      (
        await ask(cashier1, {
          kind: 'INSTANT',
          fromLocationId: s2,
          toLocationId: s1,
          lines: [{ variantId: black, quantity: 1 }],
        }).expect(200)
      ).body,
    );
    await act(cashier2, asked.id, 'dispatch', {
      lines: [{ variantId: black, quantity: 1 }],
    }).expect(200);
    await act(cashier1, asked.id, 'receive', {
      lines: [{ variantId: black, quantity: 1 }],
      note: null,
    }).expect(200);
    const actions = await context.prisma.auditLog.findMany({
      where: { entityId: asked.id },
      select: { action: true },
      orderBy: { occurredAt: 'asc' },
    });
    expect(actions.map((row) => row.action)).toEqual([
      'transfer.request',
      'transfer.dispatch',
      'transfer.receive',
    ]);
  });
});
