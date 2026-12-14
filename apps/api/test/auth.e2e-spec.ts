import { apiErrorSchema, authUserSchema, PERMISSIONS, signInResultSchema } from '@bag-erp/shared';
import request from 'supertest';
import { MAX_FAILED_SIGN_INS } from '../src/modules/auth/auth.service.js';
import {
  createTestApp,
  createUser,
  resetDatabase,
  sessionCookieOf,
  TEST_PASSWORD,
  type TestApp,
} from './support/app.js';

describe('Authentication and access', () => {
  let context: TestApp;
  const http = () => request(context.app.getHttpServer());

  const signIn = (username: string, password = TEST_PASSWORD) =>
    http().post('/api/v1/auth/sign-in').send({ username, password });

  async function signedIn(username: string): Promise<string> {
    return sessionCookieOf(await signIn(username).expect(200));
  }

  beforeAll(async () => {
    context = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(context.prisma);
  });

  afterAll(async () => {
    await context.app.close();
  });

  describe('sign-in', () => {
    it('signs in and sets a hardened session cookie', async () => {
      await createUser(context.prisma, { username: 'karim', permissions: [PERMISSIONS.USER_VIEW] });

      const response = await signIn('karim').expect(200);

      const result = signInResultSchema.parse(response.body);
      if (result.status !== 'signed_in') {
        throw new Error('Expected to be signed in');
      }
      expect(result.user.username).toBe('karim');
      expect(result.user.grants[0]?.permissions).toEqual([PERMISSIONS.USER_VIEW]);
      expect(result.user.mfa).toEqual({ required: false, enrolled: false, verified: false });
      expect(JSON.stringify(response.body)).not.toContain('passwordHash');

      const cookie = (response.headers['set-cookie'] as unknown as string[]).join(';');
      expect(cookie).toContain('__Host-bagerp-sid=');
      expect(cookie).toMatch(/HttpOnly/i);
      expect(cookie).toMatch(/Secure/i);
      expect(cookie).toMatch(/SameSite=Lax/i);
    });

    it('stores only a hash of the session token', async () => {
      await createUser(context.prisma, { username: 'karim' });

      const token = (await signedIn('karim')).split('=')[1];

      const sessions = await context.prisma.authSession.findMany();
      expect(sessions).toHaveLength(1);
      expect(sessions[0]?.id).not.toBe(token);
    });

    it('accepts the username in any case and with stray spaces', async () => {
      await createUser(context.prisma, { username: 'karim' });

      await signIn('  KaRim ').expect(200);
    });

    it('answers a wrong password and an unknown user identically', async () => {
      await createUser(context.prisma, { username: 'karim' });

      const wrongPassword = await signIn('karim', 'not-the-password').expect(401);
      const unknownUser = await signIn('nobody', 'not-the-password').expect(401);

      const a = apiErrorSchema.parse(wrongPassword.body);
      const b = apiErrorSchema.parse(unknownUser.body);
      expect(a.reason).toBe('INVALID_CREDENTIALS');
      expect({ code: a.code, reason: a.reason, message: a.message }).toEqual({
        code: b.code,
        reason: b.reason,
        message: b.message,
      });
      expect(wrongPassword.headers['set-cookie']).toBeUndefined();
    });

    it('refuses a deactivated user', async () => {
      await createUser(context.prisma, { username: 'karim', isActive: false });

      await signIn('karim').expect(401);
    });

    it('locks the account after repeated wrong passwords, even for the right one', async () => {
      const user = await createUser(context.prisma, { username: 'karim' });

      for (let attempt = 0; attempt < MAX_FAILED_SIGN_INS; attempt += 1) {
        await signIn('karim', 'a-wrong-guess').expect(401);
      }
      await signIn('karim').expect(401);

      const locked = await context.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      expect(locked.lockedUntil?.getTime()).toBeGreaterThan(Date.now());
      const actions = (await context.prisma.auditLog.findMany()).map((entry) => entry.action);
      expect(actions).toContain('auth.account_locked');

      // Once the lock has passed, the right password works again.
      await context.prisma.user.update({
        where: { id: user.id },
        data: { lockedUntil: new Date(Date.now() - 1000) },
      });
      await signIn('karim').expect(200);
    });

    it('forgets earlier failures after a successful sign-in', async () => {
      const user = await createUser(context.prisma, { username: 'karim' });

      await signIn('karim', 'a-wrong-guess').expect(401);
      await signIn('karim').expect(200);

      const row = await context.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      expect(row.failedLoginCount).toBe(0);
      expect(row.lastLoginAt).not.toBeNull();
    });

    it("refuses a sign-in posted by another website's page", async () => {
      await createUser(context.prisma, { username: 'karim' });

      await signIn('karim')
        .set('Origin', 'https://evil.example')
        .set('Sec-Fetch-Site', 'cross-site')
        .expect(403);
    });

    it('rejects a malformed body before touching the database', async () => {
      const response = await http()
        .post('/api/v1/auth/sign-in')
        .send({ username: 'karim' })
        .expect(400);

      expect(apiErrorSchema.parse(response.body).code).toBe('VALIDATION_FAILED');
    });
  });

  describe('session', () => {
    it('returns the signed-in user', async () => {
      await createUser(context.prisma, { username: 'karim' });
      const cookie = await signedIn('karim');

      const response = await http().get('/api/v1/auth/me').set('Cookie', cookie).expect(200);

      expect(authUserSchema.parse(response.body).username).toBe('karim');
    });

    it('refuses a request with no session', async () => {
      const response = await http().get('/api/v1/auth/me').expect(401);

      expect(apiErrorSchema.parse(response.body).code).toBe('UNAUTHENTICATED');
    });

    it('refuses a made-up session cookie', async () => {
      await http().get('/api/v1/auth/me').set('Cookie', '__Host-bagerp-sid=made-up-token').expect(401);
    });

    it('ends the session on sign-out', async () => {
      await createUser(context.prisma, { username: 'karim' });
      const cookie = await signedIn('karim');

      await http().post('/api/v1/auth/sign-out').set('Cookie', cookie).expect(204);

      await http().get('/api/v1/auth/me').set('Cookie', cookie).expect(401);
      expect(await context.prisma.authSession.count()).toBe(0);
    });

    it('treats sign-out without a session as done', async () => {
      await http().post('/api/v1/auth/sign-out').expect(204);
    });

    it('cuts off a deactivated user at their next request', async () => {
      const user = await createUser(context.prisma, { username: 'karim' });
      const cookie = await signedIn('karim');

      await context.prisma.user.update({ where: { id: user.id }, data: { isActive: false } });

      await http().get('/api/v1/auth/me').set('Cookie', cookie).expect(401);
    });

    it('applies a changed role at the next request', async () => {
      const user = await createUser(context.prisma, { username: 'karim' });
      const cookie = await signedIn('karim');
      await http().get('/api/v1/probe/manage-users').set('Cookie', cookie).expect(403);

      const role = await context.prisma.userRole.findFirstOrThrow({ where: { userId: user.id } });
      await context.prisma.rolePermission.create({
        data: { roleId: role.roleId, permission: PERMISSIONS.USER_MANAGE },
      });

      await http().get('/api/v1/probe/manage-users').set('Cookie', cookie).expect(200);
    });
  });

  describe('access rules', () => {
    it('answers 401, not 403, to someone who is not signed in', async () => {
      await http().get('/api/v1/probe/manage-users').expect(401);
    });

    it('lets a user with the permission through', async () => {
      await createUser(context.prisma, {
        username: 'boss',
        permissions: [PERMISSIONS.USER_MANAGE],
      });

      await http()
        .get('/api/v1/probe/manage-users')
        .set('Cookie', await signedIn('boss'))
        .expect(200);
    });

    it('refuses a user without the permission', async () => {
      await createUser(context.prisma, {
        username: 'cashier',
        permissions: [PERMISSIONS.USER_VIEW],
      });

      const response = await http()
        .get('/api/v1/probe/manage-users')
        .set('Cookie', await signedIn('cashier'))
        .expect(403);

      expect(apiErrorSchema.parse(response.body).reason).toBe('PERMISSION_DENIED');
    });

    it('gives the owner role every permission', async () => {
      await createUser(context.prisma, { username: 'owner', roleKey: 'owner' });

      await http()
        .get('/api/v1/probe/manage-users')
        .set('Cookie', await signedIn('owner'))
        .expect(200);
    });

    it('ignores a permission name the code does not know', async () => {
      const user = await createUser(context.prisma, { username: 'karim' });
      const role = await context.prisma.userRole.findFirstOrThrow({ where: { userId: user.id } });
      await context.prisma.rolePermission.create({
        data: { roleId: role.roleId, permission: 'made.up' },
      });

      const response = await http()
        .get('/api/v1/auth/me')
        .set('Cookie', await signedIn('karim'))
        .expect(200);

      expect(authUserSchema.parse(response.body).grants[0]?.permissions).toEqual([]);
    });

    it('opens an authenticated-only route to any signed-in user', async () => {
      await createUser(context.prisma, { username: 'cashier' });

      await http()
        .get('/api/v1/probe/signed-in')
        .set('Cookie', await signedIn('cashier'))
        .expect(200);
    });

    it('refuses a route that declares no access rule, even to the owner', async () => {
      await createUser(context.prisma, { username: 'owner', roleKey: 'owner' });

      await http()
        .get('/api/v1/probe/undeclared')
        .set('Cookie', await signedIn('owner'))
        .expect(403);
    });

    it('holds a user to the password change before anything else', async () => {
      await createUser(context.prisma, {
        username: 'newhire',
        roleKey: 'owner',
        mustChangePassword: true,
      });
      const cookie = await signedIn('newhire');

      const refused = await http().get('/api/v1/probe/signed-in').set('Cookie', cookie).expect(403);
      expect(apiErrorSchema.parse(refused.body).reason).toBe('PASSWORD_CHANGE_REQUIRED');

      // They can still see who they are and change the password.
      await http().get('/api/v1/auth/me').set('Cookie', cookie).expect(200);
      await http()
        .post('/api/v1/auth/password')
        .set('Cookie', cookie)
        .send({ currentPassword: TEST_PASSWORD, newPassword: 'a-brand-new-passphrase-7' })
        .expect(204);
      await http().get('/api/v1/probe/signed-in').set('Cookie', cookie).expect(200);
    });
  });

  describe('changing the password', () => {
    const NEW_PASSWORD = 'nodi-pahar-akash-2026';

    const changePassword = (cookie: string, currentPassword: string, newPassword: string) =>
      http()
        .post('/api/v1/auth/password')
        .set('Cookie', cookie)
        .send({ currentPassword, newPassword });

    it('replaces the password and signs out the other browsers', async () => {
      await createUser(context.prisma, { username: 'karim' });
      const thisBrowser = await signedIn('karim');
      const otherBrowser = await signedIn('karim');

      await changePassword(thisBrowser, TEST_PASSWORD, NEW_PASSWORD).expect(204);

      await http().get('/api/v1/auth/me').set('Cookie', thisBrowser).expect(200);
      await http().get('/api/v1/auth/me').set('Cookie', otherBrowser).expect(401);
      await signIn('karim', TEST_PASSWORD).expect(401);
      await signIn('karim', NEW_PASSWORD).expect(200);
    });

    it('needs the current password', async () => {
      await createUser(context.prisma, { username: 'karim' });

      const response = await changePassword(
        await signedIn('karim'),
        'not-my-password',
        NEW_PASSWORD,
      ).expect(400);

      expect(apiErrorSchema.parse(response.body).reason).toBe('CURRENT_PASSWORD_WRONG');
      await signIn('karim').expect(200);
    });

    it('refuses a password built on the username', async () => {
      await createUser(context.prisma, { username: 'karim' });

      const response = await changePassword(
        await signedIn('karim'),
        TEST_PASSWORD,
        'karim-is-the-best-1',
      ).expect(400);

      expect(apiErrorSchema.parse(response.body).reason).toBe('PASSWORD_CONTAINS_USERNAME');
    });

    it('refuses the same password again', async () => {
      await createUser(context.prisma, { username: 'karim' });

      const response = await changePassword(
        await signedIn('karim'),
        TEST_PASSWORD,
        TEST_PASSWORD,
      ).expect(400);

      expect(apiErrorSchema.parse(response.body).reason).toBe('PASSWORD_UNCHANGED');
    });

    it('refuses a password that is too short', async () => {
      await createUser(context.prisma, { username: 'karim' });

      await changePassword(await signedIn('karim'), TEST_PASSWORD, 'short').expect(400);
    });
  });

  describe('preferences', () => {
    it('remembers the chosen language', async () => {
      await createUser(context.prisma, { username: 'karim' });
      const cookie = await signedIn('karim');

      await http()
        .patch('/api/v1/auth/preferences')
        .set('Cookie', cookie)
        .send({ locale: 'en' })
        .expect(200);

      const me = await http().get('/api/v1/auth/me').set('Cookie', cookie).expect(200);
      expect(authUserSchema.parse(me.body).locale).toBe('en');
    });

    it('refuses a language the system does not have', async () => {
      await createUser(context.prisma, { username: 'karim' });

      await http()
        .patch('/api/v1/auth/preferences')
        .set('Cookie', await signedIn('karim'))
        .send({ locale: 'fr' })
        .expect(400);
    });
  });

  describe('audit trail', () => {
    it('records who signed in, and a failed attempt without the password', async () => {
      const user = await createUser(context.prisma, { username: 'karim' });

      await signIn('karim', 'a-wrong-guess').expect(401);
      await signIn('karim').expect(200);

      const entries = await context.prisma.auditLog.findMany({ orderBy: { occurredAt: 'asc' } });
      expect(entries.map((entry) => entry.action)).toEqual(['auth.sign_in_failed', 'auth.sign_in']);
      expect(entries[0]?.after).toEqual({ username: 'karim', cause: 'bad_password' });
      expect(JSON.stringify(entries)).not.toContain('a-wrong-guess');
      expect(entries[1]?.actorUserId).toBe(user.id);
      expect(entries[1]?.requestId).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
    });

    it('cannot be edited or deleted, even by the application itself', async () => {
      await createUser(context.prisma, { username: 'karim' });
      await signIn('karim').expect(200);

      await expect(
        context.prisma.auditLog.updateMany({ data: { action: 'tampered' } }),
      ).rejects.toThrow(/append-only/);
      await expect(context.prisma.auditLog.deleteMany()).rejects.toThrow(/append-only/);

      expect(await context.prisma.auditLog.count({ where: { action: 'auth.sign_in' } })).toBe(1);
    });
  });
});
