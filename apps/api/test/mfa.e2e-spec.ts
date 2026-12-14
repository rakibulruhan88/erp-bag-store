import {
  apiErrorSchema,
  authUserSchema,
  mfaEnrollmentSchema,
  mfaStatusSchema,
  recoveryCodesSchema,
  signInResultSchema,
} from '@bag-erp/shared';
import request from 'supertest';
import {
  createTestApp,
  createUser,
  resetDatabase,
  sessionCookieOf,
  TEST_PASSWORD,
  type TestApp,
} from './support/app.js';
import { totpCode } from './support/totp.js';

describe('Two-factor sign-in', () => {
  let context: TestApp;
  const http = () => request(context.app.getHttpServer());

  const signIn = (username: string) =>
    http().post('/api/v1/auth/sign-in').send({ username, password: TEST_PASSWORD });

  const verify = (cookie: string, body: object) =>
    http().post('/api/v1/auth/mfa/verify').set('Cookie', cookie).send(body);

  /** Signs in and sets up an authenticator. The cookie changes when it is confirmed. */
  async function enrolled(username: string) {
    let cookie = sessionCookieOf(await signIn(username).expect(200));
    const enrollment = mfaEnrollmentSchema.parse(
      (await http().post('/api/v1/auth/mfa/enroll').set('Cookie', cookie).expect(200)).body,
    );
    const confirmed = await http()
      .post('/api/v1/auth/mfa/confirm')
      .set('Cookie', cookie)
      .send({ code: totpCode(enrollment.secret) })
      .expect(200);
    cookie = sessionCookieOf(confirmed);
    const { recoveryCodes } = recoveryCodesSchema.parse(confirmed.body);
    return { cookie, secret: enrollment.secret, recoveryCodes };
  }

  /** Signs in again, up to the point where the code is asked for. */
  async function pendingSession(username: string): Promise<string> {
    const response = await signIn(username).expect(200);
    expect(signInResultSchema.parse(response.body).status).toBe('mfa_required');
    return sessionCookieOf(response);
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

  describe('setting up', () => {
    it('gives a key for the authenticator app and keeps it encrypted', async () => {
      const user = await createUser(context.prisma, { username: 'karim' });
      const cookie = sessionCookieOf(await signIn('karim').expect(200));

      const response = await http()
        .post('/api/v1/auth/mfa/enroll')
        .set('Cookie', cookie)
        .expect(200);

      const enrollment = mfaEnrollmentSchema.parse(response.body);
      expect(enrollment.uri).toMatch(/^otpauth:\/\/totp\//);
      expect(decodeURIComponent(enrollment.uri)).toContain('karim');

      const stored = await context.prisma.mfaAuthenticator.findUniqueOrThrow({
        where: { userId: user.id },
      });
      expect(stored.confirmed).toBe(false);
      expect(stored.secret).not.toContain(enrollment.secret);
    });

    it('does not switch on until a code from the app is given', async () => {
      await createUser(context.prisma, { username: 'karim' });
      const cookie = sessionCookieOf(await signIn('karim').expect(200));
      await http().post('/api/v1/auth/mfa/enroll').set('Cookie', cookie).expect(200);

      const wrong = await http()
        .post('/api/v1/auth/mfa/confirm')
        .set('Cookie', cookie)
        .send({ code: '000000' })
        .expect(401);
      expect(apiErrorSchema.parse(wrong.body).reason).toBe('MFA_CODE_INVALID');

      // A mistyped key must not lock anyone out: the next sign-in needs no code.
      expect(signInResultSchema.parse((await signIn('karim').expect(200)).body).status).toBe(
        'signed_in',
      );
    });

    it('switches on with a valid code and hands out recovery codes once', async () => {
      await createUser(context.prisma, { username: 'karim' });

      const { cookie, recoveryCodes } = await enrolled('karim');

      expect(recoveryCodes).toHaveLength(10);
      expect(new Set(recoveryCodes).size).toBe(10);

      const me = await http().get('/api/v1/auth/me').set('Cookie', cookie).expect(200);
      expect(authUserSchema.parse(me.body).mfa.enrolled).toBe(true);

      const status = await http().get('/api/v1/auth/mfa').set('Cookie', cookie).expect(200);
      expect(mfaStatusSchema.parse(status.body)).toEqual({
        required: false,
        enrolled: true,
        recoveryCodesLeft: 10,
      });

      // Only hashes of the recovery codes are stored.
      const stored = await context.prisma.mfaRecoveryCode.findMany();
      expect(stored).toHaveLength(10);
      expect(stored.map((row) => row.codeHash)).not.toContain(recoveryCodes[0]);
    });

    it('refuses to enrol again over a working authenticator', async () => {
      await createUser(context.prisma, { username: 'karim' });
      const { cookie } = await enrolled('karim');

      await http().post('/api/v1/auth/mfa/enroll').set('Cookie', cookie).expect(409);
    });

    it('rejects a code that is not six digits before checking it', async () => {
      await createUser(context.prisma, { username: 'karim' });
      const cookie = sessionCookieOf(await signIn('karim').expect(200));

      await http()
        .post('/api/v1/auth/mfa/confirm')
        .set('Cookie', cookie)
        .send({ code: '12ab' })
        .expect(400);
    });
  });

  describe('signing in', () => {
    it('asks for a code and lets nothing through until it is given', async () => {
      await createUser(context.prisma, { username: 'karim' });
      const { secret } = await enrolled('karim');

      const pending = await pendingSession('karim');
      const refused = await http().get('/api/v1/auth/me').set('Cookie', pending).expect(401);
      expect(apiErrorSchema.parse(refused.body).reason).toBe('MFA_REQUIRED');

      const done = await verify(pending, { code: totpCode(secret, 1) }).expect(200);
      const result = signInResultSchema.parse(done.body);
      expect(result.status).toBe('signed_in');

      // The session moves to a new cookie; the half-open one is dead.
      await http().get('/api/v1/auth/me').set('Cookie', sessionCookieOf(done)).expect(200);
      await http().get('/api/v1/auth/me').set('Cookie', pending).expect(401);
    });

    it('refuses a wrong code', async () => {
      await createUser(context.prisma, { username: 'karim' });
      await enrolled('karim');

      const response = await verify(await pendingSession('karim'), { code: '000000' }).expect(401);

      expect(apiErrorSchema.parse(response.body).reason).toBe('MFA_CODE_INVALID');
    });

    it('accepts each code only once', async () => {
      await createUser(context.prisma, { username: 'karim' });
      const { secret } = await enrolled('karim');
      // Setting up used the code of the current 30 seconds.
      const usedCode = totpCode(secret);

      await verify(await pendingSession('karim'), { code: usedCode }).expect(401);
    });

    it('refuses the second step without a half-open session', async () => {
      await verify('__Host-bagerp-sid=made-up', { code: '123456' }).expect(401);
    });

    it('locks out guessing, the right code included', async () => {
      await createUser(context.prisma, { username: 'karim' });
      const { secret } = await enrolled('karim');
      const pending = await pendingSession('karim');

      for (let attempt = 0; attempt < 5; attempt += 1) {
        await verify(pending, { code: '000000' }).expect(401);
      }

      await verify(pending, { code: totpCode(secret, 1) }).expect(401);
    });

    it('accepts a recovery code once, in place of the app', async () => {
      await createUser(context.prisma, { username: 'karim' });
      const { recoveryCodes } = await enrolled('karim');
      const recoveryCode = recoveryCodes[0];

      const done = await verify(await pendingSession('karim'), { recoveryCode }).expect(200);
      const status = await http()
        .get('/api/v1/auth/mfa')
        .set('Cookie', sessionCookieOf(done))
        .expect(200);
      expect(mfaStatusSchema.parse(status.body).recoveryCodesLeft).toBe(9);

      await verify(await pendingSession('karim'), { recoveryCode }).expect(401);
    });

    it('needs a code or a recovery code, not both and not neither', async () => {
      await createUser(context.prisma, { username: 'karim' });
      await enrolled('karim');
      const pending = await pendingSession('karim');

      await verify(pending, {}).expect(400);
      await verify(pending, { code: '123456', recoveryCode: 'abcdef-123456' }).expect(400);
    });
  });

  describe('roles that require it', () => {
    it('asks the user to set it up, but lets them skip it', async () => {
      await createUser(context.prisma, { username: 'boss', requiresMfa: true });
      const cookie = sessionCookieOf(await signIn('boss').expect(200));

      // The web app sees that it should ask...
      const me = await http().get('/api/v1/auth/me').set('Cookie', cookie).expect(200);
      expect(authUserSchema.parse(me.body).mfa).toEqual({
        required: true,
        enrolled: false,
        verified: false,
      });
      // ...and nothing is held back if they skip it.
      await http().get('/api/v1/probe/signed-in').set('Cookie', cookie).expect(200);
    });

    it('marks a session that gave the code as verified', async () => {
      await createUser(context.prisma, { username: 'boss', requiresMfa: true });
      const { cookie } = await enrolled('boss');

      const me = await http().get('/api/v1/auth/me').set('Cookie', cookie).expect(200);
      expect(authUserSchema.parse(me.body).mfa).toEqual({
        required: true,
        enrolled: true,
        verified: true,
      });
    });

    it('opens the system once it is set up', async () => {
      await createUser(context.prisma, { username: 'boss', requiresMfa: true });

      const { cookie } = await enrolled('boss');

      await http().get('/api/v1/probe/signed-in').set('Cookie', cookie).expect(200);
    });

    it('lets the user switch it off, as anyone may go without it', async () => {
      await createUser(context.prisma, { username: 'boss', requiresMfa: true });
      const { cookie, secret } = await enrolled('boss');

      await http()
        .post('/api/v1/auth/mfa/disable')
        .set('Cookie', cookie)
        .send({ code: totpCode(secret, 1) })
        .expect(204);
    });
  });

  describe('managing it', () => {
    it('switches off with a fresh code when the role allows', async () => {
      await createUser(context.prisma, { username: 'karim' });
      const { cookie, secret } = await enrolled('karim');

      await http()
        .post('/api/v1/auth/mfa/disable')
        .set('Cookie', cookie)
        .send({ code: totpCode(secret, 1) })
        .expect(204);

      expect(signInResultSchema.parse((await signIn('karim').expect(200)).body).status).toBe(
        'signed_in',
      );
      expect(await context.prisma.mfaRecoveryCode.count()).toBe(0);
    });

    it('does not switch off on a wrong code', async () => {
      await createUser(context.prisma, { username: 'karim' });
      const { cookie } = await enrolled('karim');

      await http()
        .post('/api/v1/auth/mfa/disable')
        .set('Cookie', cookie)
        .send({ code: '000000' })
        .expect(401);

      await pendingSession('karim');
    });

    it('replaces the recovery codes, and the old ones stop working', async () => {
      await createUser(context.prisma, { username: 'karim' });
      const { cookie, secret, recoveryCodes: oldCodes } = await enrolled('karim');

      const response = await http()
        .post('/api/v1/auth/mfa/recovery-codes')
        .set('Cookie', cookie)
        .send({ code: totpCode(secret, 1) })
        .expect(200);

      const { recoveryCodes } = recoveryCodesSchema.parse(response.body);
      expect(recoveryCodes).toHaveLength(10);
      expect(recoveryCodes).not.toEqual(oldCodes);
      await verify(await pendingSession('karim'), { recoveryCode: oldCodes[0] }).expect(401);
    });

    it('stages a new phone without dropping the old one', async () => {
      await createUser(context.prisma, { username: 'karim' });
      const { cookie, secret } = await enrolled('karim');

      const response = await http()
        .post('/api/v1/auth/mfa/replace')
        .set('Cookie', cookie)
        .expect(200);

      expect(mfaEnrollmentSchema.parse(response.body).secret).not.toBe(secret);
      // Until the new phone is confirmed, the old one still signs in.
      await verify(await pendingSession('karim'), { code: totpCode(secret, 1) }).expect(200);
    });
  });

  it('writes second-factor events to the audit trail', async () => {
    const user = await createUser(context.prisma, { username: 'karim' });
    const { secret } = await enrolled('karim');
    await verify(await pendingSession('karim'), { code: totpCode(secret, 1) }).expect(200);

    await vi.waitFor(async () => {
      const actions = (
        await context.prisma.auditLog.findMany({ where: { actorUserId: user.id } })
      ).map((entry) => entry.action);
      expect(actions).toEqual(
        expect.arrayContaining([
          'auth.mfa_enabled',
          'auth.recovery_codes_generated',
          'auth.password_accepted',
          'auth.mfa_verified',
        ]),
      );
    });
  });
});
