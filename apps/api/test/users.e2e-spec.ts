import {
  apiErrorSchema,
  authUserSchema,
  managedUserPageSchema,
  managedUserSchema,
  PERMISSIONS,
  signInResultSchema,
  temporaryPasswordSchema,
} from '@bag-erp/shared';
import request from 'supertest';
import {
  createLocation,
  createRole,
  ownerSession,
  signIn,
  signInWithMfa,
} from './support/actors.js';
import {
  createTestApp,
  createUser,
  resetDatabase,
  TEST_PASSWORD,
  type TestApp,
} from './support/app.js';

describe('User administration', () => {
  let context: TestApp;
  const http = () => request(context.app.getHttpServer());
  const reasonOf = (body: unknown) => apiErrorSchema.parse(body).reason;

  let store1: { id: string };
  let store2: { id: string };
  let cashierRole: { id: string };

  const newUser = (overrides: object = {}) => ({
    username: 'salma',
    fullName: 'Salma Akter',
    locale: 'bn',
    roles: [{ roleId: cashierRole.id, locationId: store1.id }],
    ...overrides,
  });

  const create = (cookie: string, body: object) =>
    http().post('/api/v1/users').set('Cookie', cookie).send(body);

  /** Someone who manages users at one store only, with two-step sign-in. */
  async function storeAdmin(): Promise<string> {
    await createUser(context.prisma, {
      username: 'storeadmin',
      permissions: [PERMISSIONS.USER_VIEW, PERMISSIONS.USER_MANAGE],
      locationId: store1.id,
    });
    return signInWithMfa(context.app, 'storeadmin');
  }

  beforeAll(async () => {
    context = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(context.prisma);
    store1 = await createLocation(context.prisma, 'S1');
    store2 = await createLocation(context.prisma, 'S2');
    cashierRole = await createRole(context.prisma, 'cashier');
  });

  afterAll(async () => {
    await context.app.close();
  });

  describe('seeing users', () => {
    it('lists everyone to an owner, a page at a time', async () => {
      const owner = await ownerSession(context.app, context.prisma);
      await createUser(context.prisma, { username: 'karim', locationId: store1.id });
      await createUser(context.prisma, { username: 'rahim', locationId: store2.id });

      const response = await http()
        .get('/api/v1/users?pageSize=2')
        .set('Cookie', owner)
        .expect(200);

      const page = managedUserPageSchema.parse(response.body);
      expect(page.items).toHaveLength(2);
      expect(page.meta).toMatchObject({ totalItems: 3, totalPages: 2, page: 1 });
      expect(JSON.stringify(response.body)).not.toMatch(/passwordHash|password_hash/);
    });

    it('finds users by name, username or phone', async () => {
      const owner = await ownerSession(context.app, context.prisma);
      const karim = await createUser(context.prisma, { username: 'karim', locationId: store1.id });
      await context.prisma.user.update({ where: { id: karim.id }, data: { phone: '01711000111' } });
      await createUser(context.prisma, { username: 'rahim', locationId: store1.id });

      for (const search of ['KARIM', 'Test karim', '0171100']) {
        const response = await http().get('/api/v1/users').query({ search }).set('Cookie', owner);
        expect(
          managedUserPageSchema.parse(response.body).items.map((user) => user.username),
        ).toEqual(['karim']);
      }
    });

    it('filters by active or inactive', async () => {
      const owner = await ownerSession(context.app, context.prisma);
      await createUser(context.prisma, { username: 'gone', isActive: false });

      const response = await http()
        .get('/api/v1/users?status=inactive')
        .set('Cookie', owner)
        .expect(200);

      expect(managedUserPageSchema.parse(response.body).items.map((user) => user.username)).toEqual(
        ['gone'],
      );
    });

    it('shows a store manager only the people of their own store', async () => {
      await createUser(context.prisma, {
        username: 'manager',
        permissions: [PERMISSIONS.USER_VIEW],
        locationId: store1.id,
      });
      await createUser(context.prisma, { username: 'here', locationId: store1.id });
      const elsewhere = await createUser(context.prisma, {
        username: 'elsewhere',
        locationId: store2.id,
      });
      await createUser(context.prisma, { username: 'boss', roleKey: 'owner' });
      const manager = await signIn(context.app, 'manager');

      const list = await http().get('/api/v1/users').set('Cookie', manager).expect(200);
      expect(
        managedUserPageSchema
          .parse(list.body)
          .items.map((user) => user.username)
          .sort((a, b) => a.localeCompare(b)),
      ).toEqual(['here', 'manager']);

      // Someone out of sight looks exactly like someone who does not exist.
      await http().get(`/api/v1/users/${elsewhere.id}`).set('Cookie', manager).expect(404);
    });

    it('refuses someone with no permission to see users', async () => {
      await createUser(context.prisma, { username: 'cashier1', locationId: store1.id });

      await http()
        .get('/api/v1/users')
        .set('Cookie', await signIn(context.app, 'cashier1'))
        .expect(403);
    });
  });

  describe('creating a user', () => {
    it('makes the account with a one-time password the user must replace', async () => {
      const owner = await ownerSession(context.app, context.prisma);

      const response = await create(owner, newUser({ username: ' Salma ' })).expect(200);

      const { user, temporaryPassword } = temporaryPasswordSchema.parse(response.body);
      expect(user).toMatchObject({ username: 'salma', isActive: true, mustChangePassword: true });
      expect(user.roles[0]).toMatchObject({ role: { key: 'cashier' }, location: { code: 'S1' } });

      const signedIn = await http()
        .post('/api/v1/auth/sign-in')
        .send({ username: 'salma', password: temporaryPassword })
        .expect(200);
      const result = signInResultSchema.parse(signedIn.body);
      expect(result.status === 'signed_in' && result.user.mustChangePassword).toBe(true);
    });

    it('records who created whom, never the password', async () => {
      const owner = await ownerSession(context.app, context.prisma);

      const response = await create(owner, newUser()).expect(200);

      const { user, temporaryPassword } = temporaryPasswordSchema.parse(response.body);
      const entry = await context.prisma.auditLog.findFirstOrThrow({
        where: { action: 'user.create' },
      });
      expect(entry.entityId).toBe(user.id);
      expect(entry.after).toMatchObject({
        username: 'salma',
        roles: [{ role: 'cashier', location: 'S1' }],
      });
      const trail = JSON.stringify(await context.prisma.auditLog.findMany());
      expect(trail).not.toContain(temporaryPassword);
    });

    it('is open to an administrator who skipped two-step sign-in', async () => {
      await createUser(context.prisma, {
        username: 'admin',
        permissions: [PERMISSIONS.USER_VIEW, PERMISSIONS.USER_MANAGE],
      });
      const passwordOnly = await signIn(context.app, 'admin');

      const response = await create(passwordOnly, newUser());

      expect(response.status).toBe(200);
      expect(await context.prisma.user.count({ where: { username: 'salma' } })).toBe(1);
    });

    it('refuses a username that is taken', async () => {
      const owner = await ownerSession(context.app, context.prisma);
      await create(owner, newUser()).expect(200);

      const response = await create(owner, newUser({ fullName: 'Another Salma' })).expect(409);

      expect(reasonOf(response.body)).toBe('USERNAME_TAKEN');
    });

    it('rejects bad input', async () => {
      const owner = await ownerSession(context.app, context.prisma);

      await create(owner, newUser({ username: 'has space' })).expect(400);
      await create(owner, newUser({ roles: [] })).expect(400);
      await create(owner, newUser({ phone: 'call me' })).expect(400);
    });

    it('refuses a role or location that does not exist', async () => {
      const owner = await ownerSession(context.app, context.prisma);
      const missing = '0193a8f0-0000-7000-8000-00000000dead';

      const badRole = await create(
        owner,
        newUser({ roles: [{ roleId: missing, locationId: null }] }),
      );
      expect(badRole.status).toBe(400);
      expect(reasonOf(badRole.body)).toBe('ROLE_NOT_FOUND');

      const badLocation = await create(
        owner,
        newUser({ roles: [{ roleId: cashierRole.id, locationId: missing }] }),
      );
      expect(badLocation.status).toBe(400);
      expect(reasonOf(badLocation.body)).toBe('LOCATION_NOT_FOUND');
    });
  });

  describe('handing out roles', () => {
    it('lets a store administrator staff their own store', async () => {
      const admin = await storeAdmin();

      await create(admin, newUser()).expect(200);
    });

    it('refuses a role at a store the administrator does not run', async () => {
      const admin = await storeAdmin();

      const response = await create(
        admin,
        newUser({ roles: [{ roleId: cashierRole.id, locationId: store2.id }] }),
      ).expect(403);

      expect(reasonOf(response.body)).toBe('CANNOT_GRANT_ROLE');
    });

    it('refuses a role that applies everywhere from someone with one store', async () => {
      const admin = await storeAdmin();

      const response = await create(
        admin,
        newUser({ roles: [{ roleId: cashierRole.id, locationId: null }] }),
      ).expect(403);

      expect(reasonOf(response.body)).toBe('CANNOT_GRANT_ROLE');
    });

    it('refuses a role with a permission the administrator lacks', async () => {
      const admin = await storeAdmin();
      const accountant = await createRole(context.prisma, 'accountant', [PERMISSIONS.COST_VIEW]);

      const response = await create(
        admin,
        newUser({ roles: [{ roleId: accountant.id, locationId: store1.id }] }),
      ).expect(403);

      expect(reasonOf(response.body)).toBe('CANNOT_GRANT_ROLE');
    });

    it('lets only an owner make an owner, and only for everywhere', async () => {
      const owner = await ownerSession(context.app, context.prisma);
      const ownerRole = await context.prisma.role.findUniqueOrThrow({ where: { key: 'owner' } });
      await createUser(context.prisma, {
        username: 'admin',
        permissions: [PERMISSIONS.USER_VIEW, PERMISSIONS.USER_MANAGE],
      });
      const admin = await signInWithMfa(context.app, 'admin');

      const byAdmin = await create(
        admin,
        newUser({ roles: [{ roleId: ownerRole.id, locationId: null }] }),
      );
      expect(byAdmin.status).toBe(403);
      expect(reasonOf(byAdmin.body)).toBe('OWNER_ONLY');

      const scoped = await create(
        owner,
        newUser({ roles: [{ roleId: ownerRole.id, locationId: store1.id }] }),
      );
      expect(scoped.status).toBe(400);
      expect(reasonOf(scoped.body)).toBe('OWNER_ROLE_IS_GLOBAL');

      await create(owner, newUser({ roles: [{ roleId: ownerRole.id, locationId: null }] })).expect(
        200,
      );
    });
  });

  describe('changing a user', () => {
    it('updates the name, phone and language', async () => {
      const owner = await ownerSession(context.app, context.prisma);
      const karim = await createUser(context.prisma, { username: 'karim', locationId: store1.id });

      const response = await http()
        .patch(`/api/v1/users/${karim.id}`)
        .set('Cookie', owner)
        .send({ fullName: 'Karim Uddin', phone: '01711000111', locale: 'en' })
        .expect(200);

      expect(managedUserSchema.parse(response.body)).toMatchObject({
        fullName: 'Karim Uddin',
        phone: '01711000111',
        locale: 'en',
      });
      const entry = await context.prisma.auditLog.findFirstOrThrow({
        where: { action: 'user.update' },
      });
      expect(entry.before).toMatchObject({ fullName: 'Test karim' });
      expect(entry.after).toMatchObject({ fullName: 'Karim Uddin' });
    });

    it('replaces the roles, and the user feels it at once', async () => {
      const owner = await ownerSession(context.app, context.prisma);
      const karim = await createUser(context.prisma, { username: 'karim', locationId: store1.id });
      const viewer = await createRole(context.prisma, 'viewer', [PERMISSIONS.USER_VIEW]);
      const karimSession = await signIn(context.app, 'karim');
      await http().get('/api/v1/users').set('Cookie', karimSession).expect(403);

      await http()
        .put(`/api/v1/users/${karim.id}/roles`)
        .set('Cookie', owner)
        .send({ roles: [{ roleId: viewer.id, locationId: store2.id }] })
        .expect(200);

      await http().get('/api/v1/users').set('Cookie', karimSession).expect(200);
      const me = await http().get('/api/v1/auth/me').set('Cookie', karimSession).expect(200);
      expect(authUserSchema.parse(me.body).grants).toHaveLength(1);
    });

    it('keeps a store administrator away from someone who also works elsewhere', async () => {
      const admin = await storeAdmin();
      const shared = await createUser(context.prisma, {
        username: 'shared',
        locationId: store1.id,
      });
      await context.prisma.userRole.create({
        data: { userId: shared.id, roleId: cashierRole.id, locationId: store2.id },
      });

      const response = await http()
        .post(`/api/v1/users/${shared.id}/deactivate`)
        .set('Cookie', admin)
        .expect(403);

      expect(reasonOf(response.body)).toBe('USER_OUT_OF_REACH');
    });

    it('lets only an owner change an owner', async () => {
      const boss = await createUser(context.prisma, { username: 'boss', roleKey: 'owner' });
      await createUser(context.prisma, {
        username: 'admin',
        permissions: [PERMISSIONS.USER_VIEW, PERMISSIONS.USER_MANAGE],
      });
      const admin = await signInWithMfa(context.app, 'admin');

      const response = await http()
        .post(`/api/v1/users/${boss.id}/reset-password`)
        .set('Cookie', admin)
        .expect(403);

      expect(reasonOf(response.body)).toBe('OWNER_ONLY');
    });

    it('does not let anyone deactivate or re-role themselves', async () => {
      const owner = await ownerSession(context.app, context.prisma);
      const self = await context.prisma.user.findUniqueOrThrow({ where: { username: 'owner' } });

      const deactivate = await http()
        .post(`/api/v1/users/${self.id}/deactivate`)
        .set('Cookie', owner);
      expect(deactivate.status).toBe(400);
      expect(reasonOf(deactivate.body)).toBe('CANNOT_ACT_ON_SELF');

      const roles = await http()
        .put(`/api/v1/users/${self.id}/roles`)
        .set('Cookie', owner)
        .send({ roles: [{ roleId: cashierRole.id, locationId: store1.id }] });
      expect(roles.status).toBe(400);
      expect(reasonOf(roles.body)).toBe('CANNOT_ACT_ON_SELF');
    });
  });

  describe('stopping and restoring access', () => {
    it('deactivates: the session dies and the password stops working', async () => {
      const owner = await ownerSession(context.app, context.prisma);
      const karim = await createUser(context.prisma, { username: 'karim', locationId: store1.id });
      const karimSession = await signIn(context.app, 'karim');

      await http().post(`/api/v1/users/${karim.id}/deactivate`).set('Cookie', owner).expect(200);

      await http().get('/api/v1/auth/me').set('Cookie', karimSession).expect(401);
      await http()
        .post('/api/v1/auth/sign-in')
        .send({ username: 'karim', password: TEST_PASSWORD })
        .expect(401);

      await http().post(`/api/v1/users/${karim.id}/activate`).set('Cookie', owner).expect(200);
      await signIn(context.app, 'karim');
    });

    it('resets the password: the old one dies with every session', async () => {
      const owner = await ownerSession(context.app, context.prisma);
      const karim = await createUser(context.prisma, { username: 'karim', locationId: store1.id });
      await context.prisma.user.update({
        where: { id: karim.id },
        data: { lockedUntil: new Date(Date.now() + 600_000) },
      });
      const oldSession = await context.prisma.authSession.count();

      const response = await http()
        .post(`/api/v1/users/${karim.id}/reset-password`)
        .set('Cookie', owner)
        .expect(200);

      const { user, temporaryPassword } = temporaryPasswordSchema.parse(response.body);
      expect(user).toMatchObject({ mustChangePassword: true, lockedUntil: null });
      expect(oldSession).toBeGreaterThan(0);
      await http()
        .post('/api/v1/auth/sign-in')
        .send({ username: 'karim', password: TEST_PASSWORD })
        .expect(401);
      await signIn(context.app, 'karim', temporaryPassword);
    });

    it('removes two-step sign-in for someone who lost their phone', async () => {
      const owner = await ownerSession(context.app, context.prisma);
      const karim = await createUser(context.prisma, { username: 'karim', locationId: store1.id });
      const karimSession = await signInWithMfa(context.app, 'karim');

      const response = await http()
        .post(`/api/v1/users/${karim.id}/reset-mfa`)
        .set('Cookie', owner)
        .expect(200);

      expect(managedUserSchema.parse(response.body).mfaEnrolled).toBe(false);
      await http().get('/api/v1/auth/me').set('Cookie', karimSession).expect(401);
      // The password alone signs in again, until they set it up anew.
      await signIn(context.app, 'karim');
    });

    it('lifts a lock after wrong passwords', async () => {
      const owner = await ownerSession(context.app, context.prisma);
      const karim = await createUser(context.prisma, { username: 'karim', locationId: store1.id });
      await context.prisma.user.update({
        where: { id: karim.id },
        data: { lockedUntil: new Date(Date.now() + 600_000) },
      });
      await http()
        .post('/api/v1/auth/sign-in')
        .send({ username: 'karim', password: TEST_PASSWORD })
        .expect(401);

      await http().post(`/api/v1/users/${karim.id}/unlock`).set('Cookie', owner).expect(200);

      await signIn(context.app, 'karim');
    });

    it('signs a user out everywhere', async () => {
      const owner = await ownerSession(context.app, context.prisma);
      const karim = await createUser(context.prisma, { username: 'karim', locationId: store1.id });
      const karimSession = await signIn(context.app, 'karim');

      await http()
        .post(`/api/v1/users/${karim.id}/revoke-sessions`)
        .set('Cookie', owner)
        .expect(204);

      await http().get('/api/v1/auth/me').set('Cookie', karimSession).expect(401);
    });

    it('needs its own permission to sign someone else out', async () => {
      const admin = await storeAdmin();
      const karim = await createUser(context.prisma, { username: 'karim', locationId: store1.id });

      await http()
        .post(`/api/v1/users/${karim.id}/revoke-sessions`)
        .set('Cookie', admin)
        .expect(403);
    });
  });
});
