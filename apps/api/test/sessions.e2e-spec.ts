import { apiErrorSchema, sessionListSchema } from '@bag-erp/shared';
import request from 'supertest';
import {
  createTestApp,
  createUser,
  resetDatabase,
  sessionCookieOf,
  TEST_PASSWORD,
  type TestApp,
} from './support/app.js';

describe('Sessions ("where you are signed in")', () => {
  let context: TestApp;
  const http = () => request(context.app.getHttpServer());

  async function signedIn(username: string, userAgent = 'TestBrowser/1.0'): Promise<string> {
    const response = await http()
      .post('/api/v1/auth/sign-in')
      .set('User-Agent', userAgent)
      .send({ username, password: TEST_PASSWORD })
      .expect(200);
    return sessionCookieOf(response);
  }

  const listOf = async (cookie: string) =>
    sessionListSchema.parse(
      (await http().get('/api/v1/auth/sessions').set('Cookie', cookie).expect(200)).body,
    ).sessions;

  beforeAll(async () => {
    context = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(context.prisma);
  });

  afterAll(async () => {
    await context.app.close();
  });

  it('lists the browsers a user is signed in on and marks this one', async () => {
    await createUser(context.prisma, { username: 'karim' });
    const shop = await signedIn('karim', 'ShopComputer/1.0');
    await signedIn('karim', 'Phone/2.0');

    const sessions = await listOf(shop);

    expect(sessions).toHaveLength(2);
    expect(sessions.filter((session) => session.current)).toHaveLength(1);
    expect(sessions.find((session) => session.current)?.userAgent).toBe('ShopComputer/1.0');
    expect(
      sessions.map((session) => session.userAgent ?? '').sort((a, b) => a.localeCompare(b)),
    ).toEqual(['Phone/2.0', 'ShopComputer/1.0']);
  });

  it("never shows another user's sessions", async () => {
    await createUser(context.prisma, { username: 'karim' });
    await createUser(context.prisma, { username: 'rahim' });
    await signedIn('rahim');

    expect(await listOf(await signedIn('karim'))).toHaveLength(1);
  });

  it('ends one chosen session', async () => {
    await createUser(context.prisma, { username: 'karim' });
    const shop = await signedIn('karim', 'ShopComputer/1.0');
    const phone = await signedIn('karim', 'Phone/2.0');
    const phoneSession = (await listOf(shop)).find((session) => !session.current);

    await http()
      .delete(`/api/v1/auth/sessions/${phoneSession?.id}`)
      .set('Cookie', shop)
      .expect(204);

    await http().get('/api/v1/auth/me').set('Cookie', phone).expect(401);
    await http().get('/api/v1/auth/me').set('Cookie', shop).expect(200);
  });

  it("cannot end another user's session", async () => {
    await createUser(context.prisma, { username: 'karim' });
    await createUser(context.prisma, { username: 'rahim' });
    const rahim = await signedIn('rahim');
    const rahimSession = (await listOf(rahim))[0];

    const response = await http()
      .delete(`/api/v1/auth/sessions/${rahimSession?.id}`)
      .set('Cookie', await signedIn('karim'))
      .expect(404);

    expect(apiErrorSchema.parse(response.body).reason).toBe('SESSION_NOT_FOUND');
    await http().get('/api/v1/auth/me').set('Cookie', rahim).expect(200);
  });

  it('signs out everywhere else and keeps this browser', async () => {
    await createUser(context.prisma, { username: 'karim' });
    const shop = await signedIn('karim');
    const phone = await signedIn('karim');
    const tablet = await signedIn('karim');

    await http().post('/api/v1/auth/sessions/revoke-others').set('Cookie', shop).expect(204);

    await http().get('/api/v1/auth/me').set('Cookie', phone).expect(401);
    await http().get('/api/v1/auth/me').set('Cookie', tablet).expect(401);
    expect(await listOf(shop)).toHaveLength(1);
  });

  it('rejects a malformed session id', async () => {
    await createUser(context.prisma, { username: 'karim' });

    await http()
      .delete('/api/v1/auth/sessions/not%20an%20id')
      .set('Cookie', await signedIn('karim'))
      .expect(400);
  });

  it('needs a signed-in user', async () => {
    await http().get('/api/v1/auth/sessions').expect(401);
  });
});
