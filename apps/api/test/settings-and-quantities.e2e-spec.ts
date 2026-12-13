import {
  apiErrorSchema,
  businessProfileSchema,
  PERMISSIONS,
  productPageSchema,
  stockQuantitiesSchema,
  type Permission,
} from '@bag-erp/shared';
import request from 'supertest';
import { createLocation, signIn, signInWithMfa } from './support/actors.js';
import { createTestApp, createUser, resetDatabase, type TestApp } from './support/app.js';

const { CATALOG_VIEW, COST_VIEW, SETTINGS_MANAGE, STOCK_OPENING, STOCK_VIEW } = PERMISSIONS;

describe('Business settings, stock quantities and the missing-cost filter', () => {
  let context: TestApp;
  const http = () => request(context.app.getHttpServer());
  const reasonOf = (body: unknown) => apiErrorSchema.parse(body).reason;

  const user = async (
    username: string,
    permissions: Permission[],
    locationId: string | null = null,
    mfa = false,
  ) => {
    await createUser(context.prisma, { username, permissions, locationId });
    return mfa ? signInWithMfa(context.app, username) : signIn(context.app, username);
  };

  beforeAll(async () => {
    context = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(context.prisma);
  });

  afterAll(async () => {
    await context.app.close();
  });

  describe('business profile', () => {
    const profile = {
      name: 'City Bag House',
      phone: '01700-000000',
      address: 'Shop 12, New Market',
    };

    it('is empty until set, and anyone signed in can read it', async () => {
      const cookie = await user('cashier', []);
      const response = await http()
        .get('/api/v1/settings/business')
        .set('Cookie', cookie)
        .expect(200);
      expect(businessProfileSchema.parse(response.body)).toEqual({
        name: '',
        phone: '',
        address: '',
      });
    });

    it('needs a session', async () => {
      await http().get('/api/v1/settings/business').expect(401);
    });

    it('is changed by someone who may manage settings, and the change is audited', async () => {
      const owner = await user('boss', [SETTINGS_MANAGE], null, true);
      await http().put('/api/v1/settings/business').set('Cookie', owner).send(profile).expect(200);

      const reader = await user('reader', []);
      const response = await http()
        .get('/api/v1/settings/business')
        .set('Cookie', reader)
        .expect(200);
      expect(response.body).toEqual(profile);

      const audit = await context.prisma.auditLog.findFirstOrThrow({
        where: { action: 'settings.business_profile' },
      });
      expect(audit.after).toEqual(profile);
    });

    it('trims what is typed', async () => {
      const owner = await user('boss', [SETTINGS_MANAGE], null, true);
      const response = await http()
        .put('/api/v1/settings/business')
        .set('Cookie', owner)
        .send({ name: '  City Bag House ', phone: '', address: '' })
        .expect(200);
      expect(response.body.name).toBe('City Bag House');
    });

    it('is refused to anyone else', async () => {
      const cookie = await user('manager', [CATALOG_VIEW, STOCK_VIEW], null, true);
      const response = await http()
        .put('/api/v1/settings/business')
        .set('Cookie', cookie)
        .send(profile)
        .expect(403);
      expect(reasonOf(response.body)).toBe('PERMISSION_DENIED');
    });

    it('refuses a name that is too long', async () => {
      const owner = await user('boss', [SETTINGS_MANAGE], null, true);
      await http()
        .put('/api/v1/settings/business')
        .set('Cookie', owner)
        .send({ ...profile, name: 'x'.repeat(61) })
        .expect(400);
    });
  });

  describe('stock quantities and the missing-cost filter', () => {
    let s1: string;
    let headOfficeLocation: string;
    let costed: string;
    let uncosted: string;
    let headOffice: string;

    beforeEach(async () => {
      s1 = (await createLocation(context.prisma, 'S1')).id;
      headOfficeLocation = (await createLocation(context.prisma, 'HQ', 'HEAD_OFFICE')).id;
      const category = await context.prisma.category.create({ data: { name: 'Backpack' } });
      const [black, blue] = await Promise.all(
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
              { position: 1, sku: 'P00001-01', retailPrice: 1500, colorId: black?.id },
              { position: 2, sku: 'P00001-02', retailPrice: 1500, colorId: blue?.id },
            ],
          },
        },
        include: { variants: { orderBy: { position: 'asc' } } },
      });
      [costed, uncosted] = product.variants.map((variant) => variant.id) as [string, string];
      await context.prisma.product.create({
        data: {
          code: 'P00002',
          name: 'Office Bag',
          categoryId: category.id,
          variants: {
            create: [{ position: 1, sku: 'P00002-01', retailPrice: 2500, avgCost: 1800 }],
          },
        },
      });

      headOffice = await user(
        'headoffice',
        [CATALOG_VIEW, COST_VIEW, STOCK_VIEW, STOCK_OPENING],
        null,
        true,
      );
      await http()
        .post('/api/v1/inventory/opening')
        .set('Cookie', headOffice)
        .send({
          locationId: s1,
          note: null,
          lines: [
            { variantId: costed, quantity: 7, unitCost: '600' },
            { variantId: uncosted, quantity: 3, unitCost: null },
          ],
        })
        .expect(200);
    });

    const quantities = (cookie: string, locationId: string, variantIds: string[]) =>
      http()
        .get('/api/v1/inventory/quantities')
        .query({ locationId, variantIds: variantIds.join(',') })
        .set('Cookie', cookie);

    it('gives the quantity of each variant at one location', async () => {
      const cashier = await user('cashier', [STOCK_VIEW], s1);
      const response = await quantities(cashier, s1, [costed, uncosted]).expect(200);
      expect(stockQuantitiesSchema.parse(response.body).quantities).toEqual({
        [costed]: 7,
        [uncosted]: 3,
      });
    });

    it('leaves out a variant with none there', async () => {
      const other = (await createLocation(context.prisma, 'S2')).id;
      const response = await quantities(headOffice, other, [costed]).expect(200);
      expect(response.body.quantities).toEqual({});
    });

    it('refuses a place that holds no stock', async () => {
      const response = await quantities(headOffice, headOfficeLocation, [costed]).expect(400);
      expect(reasonOf(response.body)).toBe('LOCATION_HOLDS_NO_STOCK');
    });

    it('refuses bad or too many ids', async () => {
      await quantities(headOffice, s1, ['not-an-id']).expect(400);
      const many = Array.from(
        { length: 201 },
        (_, index) => `00000000-0000-7000-8000-${String(index).padStart(12, '0')}`,
      );
      await quantities(headOffice, s1, many).expect(400);
    });

    it('is refused without permission to see stock', async () => {
      const viewer = await user('viewer', [CATALOG_VIEW]);
      await quantities(viewer, s1, [costed]).expect(403);
    });

    it('lists only products with an active variant that has no cost', async () => {
      const response = await http()
        .get('/api/v1/catalog/products')
        .query({ cost: 'missing' })
        .set('Cookie', headOffice)
        .expect(200);
      const page = productPageSchema.parse(response.body);
      expect(page.items.map((item) => item.name)).toEqual(['School Bag']);

      await context.prisma.productVariant.update({
        where: { id: uncosted },
        data: { isActive: false },
      });
      const after = await http()
        .get('/api/v1/catalog/products')
        .query({ cost: 'missing' })
        .set('Cookie', headOffice)
        .expect(200);
      expect(productPageSchema.parse(after.body).items).toEqual([]);
    });

    it('keeps the missing-cost filter from those who may not see costs', async () => {
      const cashier = await user('cashier', [CATALOG_VIEW]);
      const refused = await http()
        .get('/api/v1/catalog/products')
        .query({ cost: 'missing' })
        .set('Cookie', cashier)
        .expect(403);
      expect(reasonOf(refused.body)).toBe('PERMISSION_DENIED');
      await http().get('/api/v1/catalog/products').set('Cookie', cashier).expect(200);
    });
  });
});
