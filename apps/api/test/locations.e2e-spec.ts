import {
  apiErrorSchema,
  businessProfileSchema,
  locationListSchema,
  managedLocationListSchema,
  managedLocationSchema,
  PERMISSIONS,
} from '@bag-erp/shared';
import request from 'supertest';
import { createLocation, ownerSession, signIn } from './support/actors.js';
import { createTestApp, createUser, resetDatabase, type TestApp } from './support/app.js';

describe('Places: adding, renaming, closing and deleting stores', () => {
  let context: TestApp;
  const http = () => request(context.app.getHttpServer());
  const reasonOf = (body: unknown) => apiErrorSchema.parse(body).reason;
  let owner: string;

  const add = (body: object, cookie = owner) =>
    http().post('/api/v1/locations').set('Cookie', cookie).send(body);
  const newStore = {
    code: 's4',
    name: 'Store 4',
    type: 'STORE',
    mark: 'teal',
    phone: '',
    address: '',
  };

  /** A product with pieces at a place, as opening stock leaves it. */
  async function stockAt(locationId: string, quantity: number) {
    const category = await context.prisma.category.create({ data: { name: 'Bags' } });
    const product = await context.prisma.product.create({
      data: {
        code: 'P00001',
        name: 'Bag',
        categoryId: category.id,
        variants: { create: [{ position: 1, sku: 'P00001-01', retailPrice: 100 }] },
      },
      include: { variants: true },
    });
    await context.prisma.stockLevel.create({
      data: { locationId, variantId: product.variants[0]?.id ?? '', qtyOnHand: quantity },
    });
  }

  beforeAll(async () => {
    context = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(context.prisma);
    owner = await ownerSession(context.app, context.prisma);
  });

  afterAll(async () => {
    await context.app.close();
  });

  describe('adding', () => {
    it('adds a store with its code in capitals, and audits it', async () => {
      const response = await add(newStore).expect(200);
      const store = managedLocationSchema.parse(response.body);
      expect(store).toMatchObject({
        code: 'S4',
        name: 'Store 4',
        type: 'STORE',
        mark: 'teal',
        isActive: true,
        used: false,
      });

      await createUser(context.prisma, {
        username: 'viewer',
        permissions: [PERMISSIONS.USER_VIEW],
      });
      const viewer = await signIn(context.app, 'viewer');
      const list = locationListSchema.parse(
        (await http().get('/api/v1/locations').set('Cookie', viewer).expect(200)).body,
      );
      expect(list.locations.map((place) => place.code)).toContain('S4');

      const audit = await context.prisma.auditLog.findFirst({
        where: { action: 'location.create', entityId: store.id },
      });
      expect(audit).not.toBeNull();
    });

    it('refuses a code another place has', async () => {
      await add(newStore).expect(200);
      const response = await add({ ...newStore, name: 'Another' }).expect(409);
      expect(reasonOf(response.body)).toBe('LOCATION_CODE_TAKEN');
    });

    it('refuses a code that cannot go into document numbers, and a second head office', async () => {
      await add({ ...newStore, code: '4S' }).expect(400);
      await add({ ...newStore, code: 'S-4' }).expect(400);
      await add({ ...newStore, code: 'HQ2', type: 'HEAD_OFFICE' }).expect(400);
    });

    it('is only for someone who may manage settings', async () => {
      await createUser(context.prisma, {
        username: 'clerk',
        permissions: [PERMISSIONS.USER_VIEW],
      });
      const clerk = await signIn(context.app, 'clerk');
      await add(newStore, clerk).expect(403);
      await http().get('/api/v1/locations/manage').set('Cookie', clerk).expect(403);
    });
  });

  describe('changing', () => {
    it('renames a place and gives it its own phone and address for receipts', async () => {
      const store = await createLocation(context.prisma, 'S1');
      await http()
        .put('/api/v1/settings/business')
        .set('Cookie', owner)
        .send({ name: 'Alifa Leather', phone: '01700000000', address: 'Main road' })
        .expect(200);

      const response = await http()
        .patch(`/api/v1/locations/${store.id}`)
        .set('Cookie', owner)
        .send({ name: 'New Market', mark: null, phone: '01800000000', address: 'Shop 12' })
        .expect(200);
      expect(managedLocationSchema.parse(response.body)).toMatchObject({
        code: 'S1',
        name: 'New Market',
        phone: '01800000000',
        address: 'Shop 12',
      });

      const atStore = businessProfileSchema.parse(
        (
          await http()
            .get(`/api/v1/settings/business?locationId=${store.id}`)
            .set('Cookie', owner)
            .expect(200)
        ).body,
      );
      expect(atStore).toEqual({
        name: 'Alifa Leather',
        phone: '01800000000',
        address: 'Shop 12',
      });
      const general = businessProfileSchema.parse(
        (await http().get('/api/v1/settings/business').set('Cookie', owner).expect(200)).body,
      );
      expect(general.address).toBe('Main road');
    });

    it('falls back to the business details when a place has none', async () => {
      const store = await createLocation(context.prisma, 'S1');
      await http()
        .put('/api/v1/settings/business')
        .set('Cookie', owner)
        .send({ name: 'Alifa Leather', phone: '01700000000', address: 'Main road' })
        .expect(200);
      const atStore = businessProfileSchema.parse(
        (
          await http()
            .get(`/api/v1/settings/business?locationId=${store.id}`)
            .set('Cookie', owner)
            .expect(200)
        ).body,
      );
      expect(atStore.phone).toBe('01700000000');
    });
  });

  describe('closing', () => {
    it('refuses while the place still holds stock', async () => {
      const store = await createLocation(context.prisma, 'S1');
      await stockAt(store.id, 3);
      const response = await http()
        .post(`/api/v1/locations/${store.id}/close`)
        .set('Cookie', owner)
        .expect(409);
      expect(reasonOf(response.body)).toBe('LOCATION_HAS_STOCK');
    });

    it('refuses while staff still work there', async () => {
      const store = await createLocation(context.prisma, 'S1');
      await createUser(context.prisma, { username: 'cashier', locationId: store.id });
      const response = await http()
        .post(`/api/v1/locations/${store.id}/close`)
        .set('Cookie', owner)
        .expect(409);
      expect(reasonOf(response.body)).toBe('LOCATION_HAS_STAFF');
    });

    it('closes an empty place, keeps it out of new work, and opens it again', async () => {
      const store = await createLocation(context.prisma, 'S1');
      await stockAt(store.id, 0);

      const closed = managedLocationSchema.parse(
        (await http().post(`/api/v1/locations/${store.id}/close`).set('Cookie', owner).expect(200))
          .body,
      );
      expect(closed.isActive).toBe(false);

      const manage = managedLocationListSchema.parse(
        (await http().get('/api/v1/locations/manage').set('Cookie', owner).expect(200)).body,
      );
      expect(manage.locations.find((place) => place.id === store.id)?.isActive).toBe(false);

      // No new stock can be put at a closed place.
      const variant = await context.prisma.productVariant.findFirstOrThrow();
      const refused = await http()
        .post('/api/v1/inventory/opening')
        .set('Cookie', owner)
        .send({
          locationId: store.id,
          note: null,
          lines: [{ variantId: variant.id, quantity: 1, unitCost: null }],
        });
      expect(refused.status).toBe(400);
      expect(reasonOf(refused.body)).toBe('LOCATION_NOT_FOUND');

      const reopened = managedLocationSchema.parse(
        (await http().post(`/api/v1/locations/${store.id}/reopen`).set('Cookie', owner).expect(200))
          .body,
      );
      expect(reopened.isActive).toBe(true);

      const actions = await context.prisma.auditLog.findMany({
        where: { entityId: store.id },
        select: { action: true },
      });
      expect(actions.map((row) => row.action)).toEqual(
        expect.arrayContaining(['location.close', 'location.reopen']),
      );
    });
  });

  it('keeps the head office: it can be renamed, not closed or deleted', async () => {
    const office = await createLocation(context.prisma, 'HQ', 'HEAD_OFFICE');
    const closing = await http()
      .post(`/api/v1/locations/${office.id}/close`)
      .set('Cookie', owner)
      .expect(409);
    expect(reasonOf(closing.body)).toBe('LOCATION_IS_HEAD_OFFICE');
    const deleting = await http()
      .delete(`/api/v1/locations/${office.id}`)
      .set('Cookie', owner)
      .expect(409);
    expect(reasonOf(deleting.body)).toBe('LOCATION_IS_HEAD_OFFICE');
  });

  describe('deleting', () => {
    it('deletes a place nothing has happened at', async () => {
      const store = managedLocationSchema.parse((await add(newStore).expect(200)).body);
      await http().delete(`/api/v1/locations/${store.id}`).set('Cookie', owner).expect(204);
      expect(await context.prisma.location.findUnique({ where: { id: store.id } })).toBeNull();
      const audit = await context.prisma.auditLog.findFirst({
        where: { action: 'location.delete', entityId: store.id },
      });
      expect(audit).not.toBeNull();
    });

    it('refuses to delete a place that was used: it must be closed instead', async () => {
      const store = await createLocation(context.prisma, 'S1');
      await createUser(context.prisma, { username: 'cashier', locationId: store.id });

      const manage = managedLocationListSchema.parse(
        (await http().get('/api/v1/locations/manage').set('Cookie', owner).expect(200)).body,
      );
      expect(manage.locations.find((place) => place.id === store.id)?.used).toBe(true);

      const response = await http()
        .delete(`/api/v1/locations/${store.id}`)
        .set('Cookie', owner)
        .expect(409);
      expect(reasonOf(response.body)).toBe('LOCATION_IN_USE');
    });
  });
});
