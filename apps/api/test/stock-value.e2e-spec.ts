import { apiErrorSchema, PERMISSIONS, stockValueSchema, type Permission } from '@bag-erp/shared';
import request from 'supertest';
import { createLocation, signIn, signInWithMfa } from './support/actors.js';
import { createTestApp, createUser, resetDatabase, type TestApp } from './support/app.js';

const { STOCK_VIEW, STOCK_OPENING, COST_VIEW } = PERMISSIONS;

describe('Stock value', () => {
  let context: TestApp;
  const http = () => request(context.app.getHttpServer());
  let s1: string;
  let s2: string;
  let headOfficeLocation: string;
  let parentCategory: string;
  let headOffice: string;

  const user = async (username: string, permissions: Permission[], mfa = false) => {
    await createUser(context.prisma, { username, permissions, locationId: null });
    return mfa ? signInWithMfa(context.app, username) : signIn(context.app, username);
  };
  const value = (cookie: string, locationId?: string) =>
    http()
      .get('/api/v1/inventory/value')
      .query(locationId ? { locationId } : {})
      .set('Cookie', cookie);

  beforeAll(async () => {
    context = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(context.prisma);
    s1 = (await createLocation(context.prisma, 'S1')).id;
    s2 = (await createLocation(context.prisma, 'S2')).id;
    headOfficeLocation = (await createLocation(context.prisma, 'HQ', 'HEAD_OFFICE')).id;
    const parent = await context.prisma.category.create({ data: { name: 'Backpack' } });
    parentCategory = parent.id;
    const child = await context.prisma.category.create({
      data: { name: 'School', parentId: parent.id },
    });
    const colours = await Promise.all(
      ['Black', 'Blue'].map((name) =>
        context.prisma.attributeValue.create({ data: { kind: 'COLOR', name } }),
      ),
    );
    const bag = await context.prisma.product.create({
      data: {
        code: 'P00001',
        name: 'Office Bag',
        categoryId: parent.id,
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
    const school = await context.prisma.product.create({
      data: {
        code: 'P00002',
        name: 'School Bag',
        categoryId: child.id,
        variants: { create: [{ position: 1, sku: 'P00002-01', retailPrice: 1000 }] },
      },
      include: { variants: true },
    });
    const [black, blue] = bag.variants.map((variant) => variant.id) as [string, string];
    const red = school.variants[0]?.id ?? '';

    headOffice = await user('headoffice', [STOCK_VIEW, STOCK_OPENING, COST_VIEW], true);
    const opening = (locationId: string, lines: object[]) =>
      http()
        .post('/api/v1/inventory/opening')
        .set('Cookie', headOffice)
        .send({ locationId, note: null, lines })
        .expect(200);
    await opening(s1, [
      { variantId: black, quantity: 10, unitCost: '100' },
      { variantId: blue, quantity: 5, unitCost: null },
    ]);
    await opening(s2, [{ variantId: red, quantity: 2, unitCost: '200' }]);
  });

  afterAll(async () => {
    await context.app.close();
  });

  it('adds up worth at cost and at retail, leaving uncosted units out of profit', async () => {
    const result = stockValueSchema.parse((await value(headOffice).expect(200)).body);
    expect(result.totals).toEqual({
      units: 17,
      costedUnits: 12,
      costValue: '1400.00',
      retailValue: '24500.00',
      potentialProfit: '15600.00',
    });
    expect(result.byLocation.map((row) => [row.location.code, row.units, row.costValue])).toEqual(
      expect.arrayContaining([
        ['S1', 15, '1000.00'],
        ['S2', 2, '400.00'],
      ]),
    );
    // A sub-category counts toward its parent.
    expect(result.byCategory).toEqual([
      expect.objectContaining({ categoryId: parentCategory, name: 'Backpack', units: 17 }),
    ]);
  });

  it('narrows to one location', async () => {
    const result = stockValueSchema.parse((await value(headOffice, s2).expect(200)).body);
    expect(result.totals).toMatchObject({ units: 2, potentialProfit: '1600.00' });
    expect(result.byLocation).toHaveLength(1);
  });

  it('refuses a place that holds no stock', async () => {
    const response = await value(headOffice, headOfficeLocation).expect(400);
    expect(apiErrorSchema.parse(response.body).reason).toBe('LOCATION_HOLDS_NO_STOCK');
  });

  it('is only for those who may see costs', async () => {
    const viewer = await user('viewer', [STOCK_VIEW]);
    await value(viewer).expect(403);
  });
});
