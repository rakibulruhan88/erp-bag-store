import {
  apiErrorSchema,
  authUserSchema,
  businessAppearanceSchema,
  locationListSchema,
  locationMarksSchema,
  DEFAULT_BUSINESS_APPEARANCE,
  PERMISSIONS,
  type Permission,
} from '@bag-erp/shared';
import request from 'supertest';
import { createLocation, signIn, signInWithMfa } from './support/actors.js';
import { createTestApp, createUser, resetDatabase, type TestApp } from './support/app.js';

const { CATALOG_VIEW, SETTINGS_MANAGE, USER_VIEW } = PERMISSIONS;

describe('Appearance: the business look and each person’s own', () => {
  let context: TestApp;
  const http = () => request(context.app.getHttpServer());
  const reasonOf = (body: unknown) => apiErrorSchema.parse(body).reason;

  const user = async (username: string, permissions: Permission[] = [], mfa = false) => {
    await createUser(context.prisma, { username, permissions, locationId: null });
    return mfa ? signInWithMfa(context.app, username) : signIn(context.app, username);
  };
  const me = async (cookie: string) =>
    authUserSchema.parse(
      (await http().get('/api/v1/auth/me').set('Cookie', cookie).expect(200)).body,
    );

  beforeAll(async () => {
    context = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(context.prisma);
  });

  afterAll(async () => {
    await context.app.close();
  });

  describe('business appearance', () => {
    const eid = {
      defaultTheme: 'ocean',
      defaultMode: 'light',
      lockTheme: true,
      festival: { theme: 'festival', until: '2026-12-31' },
      brandColor: null,
    };

    it('starts as Classic, and anyone signed in can read it', async () => {
      const cookie = await user('cashier');
      const response = await http()
        .get('/api/v1/settings/appearance')
        .set('Cookie', cookie)
        .expect(200);
      expect(businessAppearanceSchema.parse(response.body)).toEqual(DEFAULT_BUSINESS_APPEARANCE);
    });

    it('needs a session', async () => {
      await http().get('/api/v1/settings/appearance').expect(401);
    });

    it('is changed by someone who may manage settings, and the change is audited', async () => {
      const owner = await user('boss', [SETTINGS_MANAGE], true);
      await http().put('/api/v1/settings/appearance').set('Cookie', owner).send(eid).expect(200);

      const reader = await user('reader');
      const response = await http()
        .get('/api/v1/settings/appearance')
        .set('Cookie', reader)
        .expect(200);
      expect(response.body).toEqual(eid);

      const audit = await context.prisma.auditLog.findFirstOrThrow({
        where: { action: 'settings.appearance' },
      });
      expect(audit.before).toEqual(DEFAULT_BUSINESS_APPEARANCE);
      expect(audit.after).toEqual(eid);
    });

    it('is refused to anyone else', async () => {
      const cookie = await user('manager', [CATALOG_VIEW], true);
      const response = await http()
        .put('/api/v1/settings/appearance')
        .set('Cookie', cookie)
        .send(eid)
        .expect(403);
      expect(reasonOf(response.body)).toBe('PERMISSION_DENIED');
    });

    it('refuses the Custom theme without the business colour, and keeps a colour in lower case', async () => {
      const owner = await user('boss', [SETTINGS_MANAGE], true);
      await http()
        .put('/api/v1/settings/appearance')
        .set('Cookie', owner)
        .send({ ...eid, defaultTheme: 'custom' })
        .expect(400);

      const response = await http()
        .put('/api/v1/settings/appearance')
        .set('Cookie', owner)
        .send({ ...eid, defaultTheme: 'custom', brandColor: '#1F7A4D' })
        .expect(200);
      expect(response.body.brandColor).toBe('#1f7a4d');
    });

    it('refuses a theme the app does not have', async () => {
      const owner = await user('boss', [SETTINGS_MANAGE], true);
      await http()
        .put('/api/v1/settings/appearance')
        .set('Cookie', owner)
        .send({ ...eid, defaultTheme: 'neon' })
        .expect(400);
    });
  });

  describe("a person's own appearance", () => {
    it('starts with nothing chosen', async () => {
      const cookie = await user('karim');
      expect((await me(cookie)).appearance).toEqual({
        theme: null,
        colorMode: null,
        fontScale: null,
      });
    });

    it('remembers a theme, light or dark, and text size, changing only what is sent', async () => {
      const cookie = await user('karim');
      await http()
        .patch('/api/v1/auth/preferences')
        .set('Cookie', cookie)
        .send({ theme: 'forest', colorMode: 'dark', fontScale: 125 })
        .expect(200);

      const answer = await http()
        .patch('/api/v1/auth/preferences')
        .set('Cookie', cookie)
        .send({ locale: 'bn' })
        .expect(200);
      expect(authUserSchema.parse(answer.body).appearance).toEqual({
        theme: 'forest',
        colorMode: 'dark',
        fontScale: 125,
      });

      const now = await me(cookie);
      expect(now.locale).toBe('bn');
      expect(now.appearance).toEqual({ theme: 'forest', colorMode: 'dark', fontScale: 125 });
    });

    it('goes back to the business default when a choice is set to null', async () => {
      const cookie = await user('karim');
      await http()
        .patch('/api/v1/auth/preferences')
        .set('Cookie', cookie)
        .send({ theme: 'rose', fontScale: 90 })
        .expect(200);
      await http()
        .patch('/api/v1/auth/preferences')
        .set('Cookie', cookie)
        .send({ theme: null })
        .expect(200);

      expect((await me(cookie)).appearance).toEqual({
        theme: null,
        colorMode: null,
        fontScale: 90,
      });
    });

    it.each([
      ['a text size off the scale', { fontScale: 155 }],
      ['a text size between steps', { fontScale: 102 }],
      ['an unknown mode', { colorMode: 'sepia' }],
      ['an unknown theme', { theme: 'neon' }],
      ['nothing at all', {}],
    ])('refuses %s', async (_what, body) => {
      const cookie = await user('karim');
      await http().patch('/api/v1/auth/preferences').set('Cookie', cookie).send(body).expect(400);
    });

    it('keeps one person’s choice to themselves', async () => {
      const karim = await user('karim');
      const rahim = await user('rahim');
      await http()
        .patch('/api/v1/auth/preferences')
        .set('Cookie', karim)
        .send({ theme: 'royal' })
        .expect(200);
      expect((await me(rahim)).appearance.theme).toBeNull();
    });

    it('reads a theme the app no longer knows as "use the default"', async () => {
      const cookie = await user('karim');
      await context.prisma.user.update({
        where: { username: 'karim' },
        data: { theme: 'retired' },
      });
      expect((await me(cookie)).appearance.theme).toBeNull();
    });

    it('is guarded by the database too', async () => {
      await createUser(context.prisma, { username: 'karim', permissions: [], locationId: null });
      await expect(
        context.prisma.user.update({ where: { username: 'karim' }, data: { fontScale: 300 } }),
      ).rejects.toThrow();
      await expect(
        context.prisma.user.update({ where: { username: 'karim' }, data: { colorMode: 'sepia' } }),
      ).rejects.toThrow();
    });
  });

  describe('location colour dots', () => {
    it('starts with none, and anyone signed in reads the dots', async () => {
      await createLocation(context.prisma, 'S1');
      const cookie = await user('cashier');
      const response = await http()
        .get('/api/v1/locations/marks')
        .set('Cookie', cookie)
        .expect(200);
      expect(locationMarksSchema.parse(response.body)).toEqual({ marks: [] });
    });

    it('is set by someone who may manage settings, shown in the list, and audited', async () => {
      const store = await createLocation(context.prisma, 'S1');
      const owner = await user('boss', [SETTINGS_MANAGE, USER_VIEW], true);
      const answer = await http()
        .put(`/api/v1/locations/${store.id}/mark`)
        .set('Cookie', owner)
        .send({ mark: 'teal' })
        .expect(200);
      expect(answer.body.mark).toBe('teal');

      const reader = await user('cashier');
      const marks = locationMarksSchema.parse(
        (await http().get('/api/v1/locations/marks').set('Cookie', reader).expect(200)).body,
      );
      expect(marks.marks).toEqual([{ locationId: store.id, mark: 'teal' }]);

      const list = locationListSchema.parse(
        (await http().get('/api/v1/locations').set('Cookie', owner).expect(200)).body,
      );
      expect(list.locations.find((place) => place.id === store.id)?.mark).toBe('teal');

      const audit = await context.prisma.auditLog.findFirstOrThrow({
        where: { action: 'location.mark' },
      });
      expect(audit.before).toEqual({ mark: null });
      expect(audit.after).toEqual({ mark: 'teal' });
    });

    it('takes a dot away with null', async () => {
      const store = await createLocation(context.prisma, 'S1');
      const owner = await user('boss', [SETTINGS_MANAGE], true);
      const put = (mark: string | null) =>
        http().put(`/api/v1/locations/${store.id}/mark`).set('Cookie', owner).send({ mark });
      await put('pink').expect(200);
      expect((await put(null).expect(200)).body.mark).toBeNull();
    });

    it('refuses a colour that is not on the list, an unknown place, and anyone else', async () => {
      const store = await createLocation(context.prisma, 'S1');
      const owner = await user('boss', [SETTINGS_MANAGE], true);
      await http()
        .put(`/api/v1/locations/${store.id}/mark`)
        .set('Cookie', owner)
        .send({ mark: 'red' })
        .expect(400);
      await http()
        .put('/api/v1/locations/0196a9d4-0000-7000-8000-000000000000/mark')
        .set('Cookie', owner)
        .send({ mark: 'blue' })
        .expect(404);

      const manager = await user('manager', [CATALOG_VIEW], true);
      const refused = await http()
        .put(`/api/v1/locations/${store.id}/mark`)
        .set('Cookie', manager)
        .send({ mark: 'blue' })
        .expect(403);
      expect(reasonOf(refused.body)).toBe('PERMISSION_DENIED');
    });

    it('is guarded by the database too', async () => {
      const store = await createLocation(context.prisma, 'S1');
      await expect(
        context.prisma.location.update({ where: { id: store.id }, data: { markColor: 'red' } }),
      ).rejects.toThrow();
    });
  });
});
