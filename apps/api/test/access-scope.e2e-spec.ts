import { apiErrorSchema, PERMISSIONS } from '@bag-erp/shared';
import request from 'supertest';
import { createLocation, ownerSession, signIn } from './support/actors.js';
import { createTestApp, createUser, resetDatabase, type TestApp } from './support/app.js';

const P = PERMISSIONS;

/**
 * Things that belong to the whole business are not opened up by a grant at
 * one store, and an administrator cannot reach past their own authority.
 * These matter only with custom roles: the built-in ones grant such
 * permissions everywhere.
 */
describe('Store-level grants and administrators', () => {
  let context: TestApp;
  let s1: string;
  const http = () => request(context.app.getHttpServer());
  const reasonOf = (body: unknown) => apiErrorSchema.parse(body).reason;
  const call = (method: 'get' | 'post' | 'put', path: string, cookie: string) =>
    http()[method](`/api/v1/${path}`).set('Cookie', cookie);

  beforeAll(async () => {
    context = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(context.prisma);
    s1 = (await createLocation(context.prisma, 'S1')).id;
  });

  afterAll(async () => {
    await context.app.close();
  });

  it('does not let a store-level grant pay suppliers or see stock worth', async () => {
    await createUser(context.prisma, {
      username: 'storepayer',
      permissions: [P.SUPPLIER_PAY, P.PURCHASE_VIEW, P.STOCK_VIEW, P.COST_VIEW],
      locationId: s1,
    });
    const cookie = await signIn(context.app, 'storepayer');
    await call('post', 'supplier-payments', cookie).send({}).expect(403);
    await call('get', 'inventory/value', cookie).expect(403);
  });

  it('refuses to change a user who outranks the administrator', async () => {
    await createUser(context.prisma, {
      username: 'storeadmin',
      permissions: [P.USER_MANAGE, P.SALE_CREATE],
      locationId: s1,
    });
    const admin = await signIn(context.app, 'storeadmin');
    const manager = await createUser(context.prisma, {
      username: 'storemanager',
      permissions: [P.SALE_CREATE, P.SALE_VOID],
      locationId: s1,
    });
    const cashier = await createUser(context.prisma, {
      username: 'storecashier',
      permissions: [P.SALE_CREATE],
      locationId: s1,
    });

    for (const action of ['reset-password', 'reset-mfa', 'deactivate', 'unlock']) {
      const refused = await call('post', `users/${manager.id}/${action}`, admin).expect(403);
      expect(reasonOf(refused.body)).toBe('USER_OUTRANKS_YOU');
    }
    await call('post', `users/${cashier.id}/reset-password`, admin).expect(200);
  });

  it('lets only an owner change the discount limit of a role they hold', async () => {
    const admin = await createUser(context.prisma, {
      username: 'roleadmin',
      permissions: [P.ROLE_MANAGE],
      locationId: null,
    });
    const role = await context.prisma.userRole.findFirstOrThrow({ where: { userId: admin.id } });
    const cookie = await signIn(context.app, 'roleadmin');
    const limit = { percent: '50', amount: '100000' };
    const own = await call('put', `roles/${role.roleId}/discount-limit`, cookie)
      .send(limit)
      .expect(400);
    expect(reasonOf(own.body)).toBe('CANNOT_ACT_ON_SELF');

    const owner = await ownerSession(context.app, context.prisma);
    await call('put', `roles/${role.roleId}/discount-limit`, owner).send(limit).expect(200);
  });
});
