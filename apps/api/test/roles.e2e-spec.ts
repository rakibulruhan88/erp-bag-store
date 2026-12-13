import {
  apiErrorSchema,
  auditPageSchema,
  locationListSchema,
  managedRoleListSchema,
  managedRoleSchema,
  PERMISSIONS,
} from '@bag-erp/shared';
import request from 'supertest';
import {
  createLocation,
  createRole,
  ownerSession,
  signIn,
  signInWithMfa,
} from './support/actors.js';
import { createTestApp, createUser, resetDatabase, type TestApp } from './support/app.js';

describe('Roles, locations and the audit log', () => {
  let context: TestApp;
  const http = () => request(context.app.getHttpServer());
  const reasonOf = (body: unknown) => apiErrorSchema.parse(body).reason;

  const role = (overrides: object = {}) => ({
    name: 'Shift Lead',
    permissions: [PERMISSIONS.USER_VIEW],
    requiresMfa: false,
    ...overrides,
  });

  beforeAll(async () => {
    context = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(context.prisma);
  });

  afterAll(async () => {
    await context.app.close();
  });

  describe('roles', () => {
    it('sets the discount limit, on built-in roles too but never the owner', async () => {
      const owner = await ownerSession(context.app, context.prisma);
      const cashierRole = await createRole(context.prisma, 'cashier', [], { isSystem: true });
      const response = await http()
        .put(`/api/v1/roles/${cashierRole.id}/discount-limit`)
        .set('Cookie', owner)
        .send({ percent: '7.5', amount: null })
        .expect(200);
      expect(managedRoleSchema.parse(response.body).discountLimit).toEqual({
        percent: '7.50',
        amount: null,
      });
      await http()
        .put(`/api/v1/roles/${cashierRole.id}/discount-limit`)
        .set('Cookie', owner)
        .send({ percent: '101', amount: null })
        .expect(400);
      const ownerRole = await context.prisma.role.findUniqueOrThrow({ where: { key: 'owner' } });
      await http()
        .put(`/api/v1/roles/${ownerRole.id}/discount-limit`)
        .set('Cookie', owner)
        .send({ percent: '5', amount: null })
        .expect(400);
    });

    it('lists every role with what it allows and how many hold it', async () => {
      const owner = await ownerSession(context.app, context.prisma);
      await createRole(context.prisma, 'cashier', [], { isSystem: true });

      const response = await http().get('/api/v1/roles').set('Cookie', owner).expect(200);

      const { roles } = managedRoleListSchema.parse(response.body);
      const ownerRole = roles.find((item) => item.key === 'owner');
      expect(ownerRole?.userCount).toBe(1);
      expect(ownerRole?.permissions).toContain(PERMISSIONS.ROLE_MANAGE);
      expect(roles.find((item) => item.key === 'cashier')).toMatchObject({
        isSystem: true,
        userCount: 0,
      });
    });

    it('creates a custom role', async () => {
      const owner = await ownerSession(context.app, context.prisma);

      const response = await http()
        .post('/api/v1/roles')
        .set('Cookie', owner)
        .send(role())
        .expect(200);

      const created = managedRoleSchema.parse(response.body);
      expect(created).toMatchObject({ name: 'Shift Lead', isSystem: false, requiresMfa: false });
      expect(created.key).toMatch(/^custom_shift_lead_[0-9a-f]{4}$/);
    });

    it('forces two-step sign-in onto a role that can manage users', async () => {
      const owner = await ownerSession(context.app, context.prisma);

      const response = await http()
        .post('/api/v1/roles')
        .set('Cookie', owner)
        .send(
          role({
            permissions: [PERMISSIONS.USER_VIEW, PERMISSIONS.USER_MANAGE],
            requiresMfa: false,
          }),
        )
        .expect(200);

      expect(managedRoleSchema.parse(response.body).requiresMfa).toBe(true);
    });

    it('changes what the holders of a role can do, at once', async () => {
      const owner = await ownerSession(context.app, context.prisma);
      const created = managedRoleSchema.parse(
        (
          await http()
            .post('/api/v1/roles')
            .set('Cookie', owner)
            .send(role({ permissions: [] }))
        ).body,
      );
      await createUser(context.prisma, { username: 'karim', roleKey: created.key });
      const karim = await signIn(context.app, 'karim');
      await http().get('/api/v1/users').set('Cookie', karim).expect(403);

      await http()
        .put(`/api/v1/roles/${created.id}`)
        .set('Cookie', owner)
        .send(role({ name: 'Shift Lead 2', permissions: [PERMISSIONS.USER_VIEW] }))
        .expect(200);

      await http().get('/api/v1/users').set('Cookie', karim).expect(200);
    });

    it('keeps the built-in roles as they are', async () => {
      const owner = await ownerSession(context.app, context.prisma);
      const builtIn = await createRole(context.prisma, 'cashier', [], { isSystem: true });

      const update = await http()
        .put(`/api/v1/roles/${builtIn.id}`)
        .set('Cookie', owner)
        .send(role());
      expect(update.status).toBe(400);
      expect(reasonOf(update.body)).toBe('SYSTEM_ROLE_LOCKED');

      const remove = await http().delete(`/api/v1/roles/${builtIn.id}`).set('Cookie', owner);
      expect(remove.status).toBe(400);
      expect(reasonOf(remove.body)).toBe('SYSTEM_ROLE_LOCKED');
    });

    it('refuses a permission the author does not hold', async () => {
      await createUser(context.prisma, {
        username: 'roleadmin',
        permissions: [PERMISSIONS.ROLE_MANAGE, PERMISSIONS.USER_VIEW],
      });
      const roleAdmin = await signInWithMfa(context.app, 'roleadmin');

      const response = await http()
        .post('/api/v1/roles')
        .set('Cookie', roleAdmin)
        .send(role({ permissions: [PERMISSIONS.COST_VIEW] }))
        .expect(403);

      expect(reasonOf(response.body)).toBe('CANNOT_GRANT_PERMISSION');
    });

    it('refuses someone who manages roles at one location only', async () => {
      const store = await createLocation(context.prisma, 'S1');
      await createUser(context.prisma, {
        username: 'local',
        permissions: [PERMISSIONS.ROLE_MANAGE],
        locationId: store.id,
      });

      await http()
        .post('/api/v1/roles')
        .set('Cookie', await signInWithMfa(context.app, 'local'))
        .send(role({ permissions: [] }))
        .expect(403);
    });

    it('refuses a second role with the same name, whatever the case', async () => {
      const owner = await ownerSession(context.app, context.prisma);
      await http().post('/api/v1/roles').set('Cookie', owner).send(role()).expect(200);

      const response = await http()
        .post('/api/v1/roles')
        .set('Cookie', owner)
        .send(role({ name: 'shift lead' }))
        .expect(409);

      expect(reasonOf(response.body)).toBe('ROLE_NAME_TAKEN');
    });

    it('rejects a permission the system does not have', async () => {
      const owner = await ownerSession(context.app, context.prisma);

      await http()
        .post('/api/v1/roles')
        .set('Cookie', owner)
        .send(role({ permissions: ['made.up'] }))
        .expect(400);
    });

    it('deletes a custom role only when nobody holds it', async () => {
      const owner = await ownerSession(context.app, context.prisma);
      const created = managedRoleSchema.parse(
        (await http().post('/api/v1/roles').set('Cookie', owner).send(role())).body,
      );
      const karim = await createUser(context.prisma, { username: 'karim', roleKey: created.key });

      const inUse = await http()
        .delete(`/api/v1/roles/${created.id}`)
        .set('Cookie', owner)
        .expect(409);
      expect(reasonOf(inUse.body)).toBe('ROLE_IN_USE');

      await context.prisma.userRole.deleteMany({ where: { userId: karim.id } });
      await http().delete(`/api/v1/roles/${created.id}`).set('Cookie', owner).expect(204);
      expect(await context.prisma.role.count({ where: { id: created.id } })).toBe(0);
    });

    it('is open to a role administrator who skipped two-step sign-in', async () => {
      await createUser(context.prisma, {
        username: 'roleadmin',
        permissions: [PERMISSIONS.ROLE_MANAGE],
      });

      const response = await http()
        .post('/api/v1/roles')
        .set('Cookie', await signIn(context.app, 'roleadmin'))
        .send(role({ permissions: [] }));

      expect(response.status).toBe(200);
      expect(await context.prisma.role.count({ where: { name: 'Shift Lead' } })).toBe(1);
    });
  });

  describe('locations', () => {
    it('lists the active locations', async () => {
      const owner = await ownerSession(context.app, context.prisma);
      await createLocation(context.prisma, 'S1');
      const closed = await createLocation(context.prisma, 'S9');
      await context.prisma.location.update({ where: { id: closed.id }, data: { isActive: false } });

      const response = await http().get('/api/v1/locations').set('Cookie', owner).expect(200);

      expect(locationListSchema.parse(response.body).locations.map((item) => item.code)).toEqual([
        'S1',
      ]);
    });
  });

  describe('audit log', () => {
    it('lists events newest first, with who did them', async () => {
      const owner = await ownerSession(context.app, context.prisma);

      const response = await http()
        .get('/api/v1/audit-logs?pageSize=50')
        .set('Cookie', owner)
        .expect(200);

      const page = auditPageSchema.parse(response.body);
      expect(page.items.length).toBeGreaterThan(0);
      const times = page.items.map((entry) => entry.occurredAt);
      expect(times).toEqual([...times].sort((a, b) => b.localeCompare(a)));
      expect(page.items.find((entry) => entry.action === 'auth.sign_in')?.actor).toMatchObject({
        username: 'owner',
      });
    });

    it('filters by kind of event, by person and by day', async () => {
      const owner = await ownerSession(context.app, context.prisma);
      await http().post('/api/v1/roles').set('Cookie', owner).send(role()).expect(200);
      const self = await context.prisma.user.findUniqueOrThrow({ where: { username: 'owner' } });
      const list = async (query: object) =>
        auditPageSchema.parse(
          (await http().get('/api/v1/audit-logs').query(query).set('Cookie', owner).expect(200))
            .body,
        );

      expect((await list({ action: 'role.create' })).items.map((entry) => entry.action)).toEqual([
        'role.create',
      ]);
      const authOnly = await list({ action: 'auth.' });
      expect(authOnly.items.length).toBeGreaterThan(0);
      expect(authOnly.items.every((entry) => entry.action.startsWith('auth.'))).toBe(true);

      expect((await list({ actorUserId: self.id })).meta.totalItems).toBeGreaterThan(0);
      expect((await list({ from: '2020-01-01', to: '2020-01-31' })).meta.totalItems).toBe(0);
      expect((await list({ from: '2020-01-01' })).meta.totalItems).toBeGreaterThan(0);
    });

    it('rejects a date that is not a date', async () => {
      const owner = await ownerSession(context.app, context.prisma);

      await http().get('/api/v1/audit-logs?from=yesterday').set('Cookie', owner).expect(400);
    });

    it('is closed to someone with authority over one location only', async () => {
      const store = await createLocation(context.prisma, 'S1');
      await createUser(context.prisma, {
        username: 'local',
        permissions: [PERMISSIONS.AUDIT_VIEW],
        locationId: store.id,
      });

      await http()
        .get('/api/v1/audit-logs')
        .set('Cookie', await signIn(context.app, 'local'))
        .expect(403);
    });

    it('is closed to someone without the permission', async () => {
      await createUser(context.prisma, { username: 'karim' });

      await http()
        .get('/api/v1/audit-logs')
        .set('Cookie', await signIn(context.app, 'karim'))
        .expect(403);
    });
  });
});
