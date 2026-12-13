import { apiErrorSchema } from '@bag-erp/shared';
import { HttpException } from '@nestjs/common';
import { Prisma } from '../src/generated/prisma/client.js';
import { InventoryService, type Posting } from '../src/modules/inventory/inventory.service.js';
import { createLocation } from './support/actors.js';
import { createTestApp, createUser, resetDatabase, type TestApp } from './support/app.js';

/**
 * The stock ledger itself, through InventoryService. These are the rules
 * everything else stands on: stock never goes negative, levels always equal
 * the ledger, and concurrent postings neither lose updates nor deadlock.
 */
describe('Stock ledger', () => {
  let context: TestApp;
  let inventory: InventoryService;
  let store: string;
  let warehouse: string;
  let black: string;
  let blue: string;
  let actor: string;

  const post = (posting: Omit<Posting, 'actorId'>) =>
    context.prisma.$transaction((tx) => inventory.post(tx, { ...posting, actorId: actor }));

  const level = async (locationId: string, variantId: string) =>
    (
      await context.prisma.stockLevel.findUnique({
        where: { locationId_variantId: { locationId, variantId } },
      })
    )?.qtyOnHand ?? 0;

  const avg = async (variantId: string) =>
    (
      await context.prisma.productVariant.findUniqueOrThrow({ where: { id: variantId } })
    ).avgCost?.toFixed(4) ?? null;

  /** What a refused posting said, as the API would send it. */
  async function refusal(promise: Promise<unknown>) {
    try {
      await promise;
    } catch (error) {
      if (error instanceof HttpException) {
        return apiErrorSchema
          .partial()
          .parse({ ...(error.getResponse() as object), statusCode: error.getStatus() });
      }
      throw error;
    }
    throw new Error('The posting was not refused');
  }

  beforeAll(async () => {
    context = await createTestApp();
    inventory = context.app.get(InventoryService);
  });

  beforeEach(async () => {
    await resetDatabase(context.prisma);
    actor = (await createUser(context.prisma, { username: 'keeper' })).id;
    store = (await createLocation(context.prisma, 'S1')).id;
    warehouse = (await createLocation(context.prisma, 'WH', 'WAREHOUSE')).id;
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
    [black, blue] = product.variants.map((variant) => variant.id) as [string, string];
  });

  afterAll(async () => {
    await context.app.close();
  });

  it('moves stock in and out, and records each movement with the balance after it', async () => {
    await post({ kind: 'OPENING', lines: [{ locationId: store, variantId: black, quantity: 10 }] });
    await post({
      kind: 'ADJUSTMENT',
      lines: [{ locationId: store, variantId: black, quantity: -3 }],
    });

    expect(await level(store, black)).toBe(7);
    const movements = await context.prisma.stockMovement.findMany({
      orderBy: { createdAt: 'asc' },
    });
    expect(
      movements.map((movement) => [movement.kind, movement.quantity, movement.qtyAfter]),
    ).toEqual([
      ['OPENING', 10, 10],
      ['ADJUSTMENT', -3, 7],
    ]);
  });

  it('refuses to take more than there is, names what ran short, and changes nothing', async () => {
    await post({ kind: 'OPENING', lines: [{ locationId: store, variantId: black, quantity: 2 }] });

    const refused = await refusal(
      post({
        kind: 'ADJUSTMENT',
        lines: [
          { locationId: store, variantId: black, quantity: -1 },
          { locationId: store, variantId: blue, quantity: -1 },
        ],
      }),
    );

    expect(refused).toMatchObject({
      statusCode: 409,
      reason: 'INSUFFICIENT_STOCK',
      details: ['P00001-02 @ S1: 0 on hand, 1 needed'],
    });
    // All or nothing: the black bag, which was there, did not move either.
    expect(await level(store, black)).toBe(2);
    expect(await context.prisma.stockMovement.count()).toBe(1);
  });

  it('lets the database refuse a negative level even if code got past the check', async () => {
    await post({ kind: 'OPENING', lines: [{ locationId: store, variantId: black, quantity: 1 }] });

    await expect(
      context.prisma.stockLevel.update({
        where: { locationId_variantId: { locationId: store, variantId: black } },
        data: { qtyOnHand: -1 },
      }),
    ).rejects.toThrow();
  });

  it('keeps the ledger append-only', async () => {
    await post({ kind: 'OPENING', lines: [{ locationId: store, variantId: black, quantity: 1 }] });

    await expect(
      context.prisma.stockMovement.updateMany({ data: { quantity: 5 } }),
    ).rejects.toThrow(/append-only/);
    await expect(context.prisma.stockMovement.deleteMany()).rejects.toThrow(/append-only/);
  });

  describe('average cost', () => {
    it('moves with each costed arrival, across all locations', async () => {
      await post({
        kind: 'OPENING',
        lines: [
          { locationId: store, variantId: black, quantity: 10, unitCost: new Prisma.Decimal(100) },
        ],
      });
      expect(await avg(black)).toBe('100.0000');

      // 10 at 100 already held, 30 more arrive at 200 elsewhere: (1000 + 6000) / 40.
      await post({
        kind: 'OPENING',
        lines: [
          {
            locationId: warehouse,
            variantId: black,
            quantity: 30,
            unitCost: new Prisma.Decimal(200),
          },
        ],
      });
      expect(await avg(black)).toBe('175.0000');
    });

    it('is not moved by arrivals without a cost, or by stock leaving', async () => {
      await post({
        kind: 'OPENING',
        lines: [
          {
            locationId: store,
            variantId: black,
            quantity: 4,
            unitCost: new Prisma.Decimal('99.5'),
          },
        ],
      });
      await post({
        kind: 'ADJUSTMENT',
        lines: [{ locationId: store, variantId: black, quantity: 6 }],
      });
      await post({
        kind: 'ADJUSTMENT',
        lines: [{ locationId: store, variantId: black, quantity: -5 }],
      });

      expect(await avg(black)).toBe('99.5000');
      // Movements that bring no cost of their own are recorded at the average.
      const costs = await context.prisma.stockMovement.findMany({ orderBy: { createdAt: 'asc' } });
      expect(costs.map((movement) => movement.unitCost?.toFixed(2) ?? null)).toEqual([
        '99.50',
        '99.50',
        '99.50',
      ]);
    });

    it('stays unknown until a cost is given, then starts from it', async () => {
      await post({
        kind: 'OPENING',
        lines: [{ locationId: store, variantId: black, quantity: 5, unitCost: null }],
      });
      expect(await avg(black)).toBeNull();

      await post({
        kind: 'OPENING',
        lines: [
          {
            locationId: warehouse,
            variantId: black,
            quantity: 5,
            unitCost: new Prisma.Decimal(80),
          },
        ],
      });
      // Nothing was known about the first five, so the known cost stands.
      expect(await avg(black)).toBe('80.0000');
    });

    it('restarts from the new cost once everything held is gone', async () => {
      await post({
        kind: 'OPENING',
        lines: [
          { locationId: store, variantId: black, quantity: 2, unitCost: new Prisma.Decimal(100) },
        ],
      });
      await post({
        kind: 'ADJUSTMENT',
        lines: [{ locationId: store, variantId: black, quantity: -2 }],
      });
      await post({
        kind: 'OPENING',
        lines: [
          { locationId: store, variantId: black, quantity: 1, unitCost: new Prisma.Decimal(300) },
        ],
      });

      expect(await avg(black)).toBe('300.0000');
    });
  });

  describe('at the same moment', () => {
    it('lets exactly as many succeed as there is stock, and never goes below zero', async () => {
      await post({
        kind: 'OPENING',
        lines: [{ locationId: store, variantId: black, quantity: 10 }],
      });

      const attempts = await Promise.allSettled(
        Array.from({ length: 25 }, () =>
          post({
            kind: 'ADJUSTMENT',
            lines: [{ locationId: store, variantId: black, quantity: -1 }],
          }),
        ),
      );

      expect(attempts.filter((attempt) => attempt.status === 'fulfilled')).toHaveLength(10);
      const failures = attempts.filter((attempt) => attempt.status === 'rejected');
      expect(failures).toHaveLength(15);
      for (const failure of failures) {
        expect((failure.reason as HttpException).getStatus()).toBe(409);
      }
      expect(await level(store, black)).toBe(0);
      const balances = await context.prisma.stockMovement.findMany({
        where: { kind: 'ADJUSTMENT' },
        orderBy: { qtyAfter: 'desc' },
        select: { qtyAfter: true },
      });
      // Each sale saw the one before it: no two read the same balance.
      expect(balances.map((movement) => movement.qtyAfter)).toEqual([9, 8, 7, 6, 5, 4, 3, 2, 1, 0]);
    });

    it('loses no arrival when many land together', async () => {
      await Promise.all(
        Array.from({ length: 20 }, (_, index) =>
          post({
            kind: 'OPENING',
            lines: [
              {
                locationId: index % 2 ? store : warehouse,
                variantId: black,
                quantity: 3,
                unitCost: new Prisma.Decimal(100 + index),
              },
            ],
          }),
        ),
      );

      expect((await level(store, black)) + (await level(warehouse, black))).toBe(60);
      const cost = Number(await avg(black));
      expect(cost).toBeGreaterThanOrEqual(100);
      expect(cost).toBeLessThanOrEqual(119);
      expect((await inventory.reconcile()).mismatches).toEqual([]);
    });

    it('does not deadlock when postings touch the same items in opposite order', async () => {
      await post({
        kind: 'OPENING',
        lines: [
          { locationId: store, variantId: black, quantity: 50 },
          { locationId: store, variantId: blue, quantity: 50 },
        ],
      });

      await Promise.all(
        Array.from({ length: 20 }, (_, index) =>
          post({
            kind: 'ADJUSTMENT',
            lines:
              index % 2
                ? [
                    { locationId: store, variantId: black, quantity: -1 },
                    { locationId: store, variantId: blue, quantity: -1 },
                  ]
                : [
                    { locationId: store, variantId: blue, quantity: -1 },
                    { locationId: store, variantId: black, quantity: -1 },
                  ],
          }),
        ),
      );

      expect(await level(store, black)).toBe(30);
      expect(await level(store, blue)).toBe(30);
    });
  });

  describe('reconciliation', () => {
    it('finds nothing wrong when all stock moved through the ledger', async () => {
      await post({
        kind: 'OPENING',
        lines: [{ locationId: store, variantId: black, quantity: 5 }],
      });
      await post({
        kind: 'ADJUSTMENT',
        lines: [{ locationId: store, variantId: black, quantity: -2 }],
      });

      expect(await inventory.reconcile()).toMatchObject({ levels: 1, mismatches: [] });
    });

    it('finds a level changed behind the ledger’s back', async () => {
      await post({
        kind: 'OPENING',
        lines: [{ locationId: store, variantId: black, quantity: 5 }],
      });
      await context.prisma.$executeRaw`UPDATE stock_levels SET qty_on_hand = 9`;

      expect((await inventory.reconcile()).mismatches).toEqual([
        { locationCode: 'S1', sku: 'P00001-01', onHand: 9, ledger: 5 },
      ]);
    });
  });

  it('refuses a posting that lists the same item twice, or a cost on stock leaving', async () => {
    await expect(
      post({
        kind: 'ADJUSTMENT',
        lines: [
          { locationId: store, variantId: black, quantity: 1 },
          { locationId: store, variantId: black, quantity: 1 },
        ],
      }),
    ).rejects.toThrow(/twice/);
    await expect(
      post({ kind: 'OPENING', lines: [{ locationId: store, variantId: black, quantity: -1 }] }),
    ).rejects.toThrow(/only adds/);
    expect(await context.prisma.stockMovement.count()).toBe(0);
  });
});
