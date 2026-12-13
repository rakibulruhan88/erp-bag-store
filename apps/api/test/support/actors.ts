import type { NestExpressApplication } from '@nestjs/platform-express';
import { mfaEnrollmentSchema, type Permission } from '@bag-erp/shared';
import request from 'supertest';
import type { PrismaService } from '../../src/prisma/prisma.service.js';
import { createUser, sessionCookieOf, TEST_PASSWORD } from './app.js';
import { totpCode } from './totp.js';

/** Signs in with a password and returns the session cookie. */
export async function signIn(
  app: NestExpressApplication,
  username: string,
  password = TEST_PASSWORD,
): Promise<string> {
  const response = await request(app.getHttpServer())
    .post('/api/v1/auth/sign-in')
    .send({ username, password })
    .expect(200);
  return sessionCookieOf(response);
}

/**
 * Signs in and sets up an authenticator, which leaves the session verified:
 * what every administrative route demands. The cookie changes on the way.
 */
export async function signInWithMfa(
  app: NestExpressApplication,
  username: string,
): Promise<string> {
  const http = () => request(app.getHttpServer());
  const cookie = await signIn(app, username);
  const enrollment = mfaEnrollmentSchema.parse(
    (await http().post('/api/v1/auth/mfa/enroll').set('Cookie', cookie).expect(200)).body,
  );
  const confirmed = await http()
    .post('/api/v1/auth/mfa/confirm')
    .set('Cookie', cookie)
    .send({ code: totpCode(enrollment.secret) })
    .expect(200);
  return sessionCookieOf(confirmed);
}

export function createLocation(
  prisma: PrismaService,
  code: string,
  type: 'STORE' | 'WAREHOUSE' | 'FACTORY' | 'HEAD_OFFICE' = 'STORE',
) {
  return prisma.location.create({ data: { code, name: `Location ${code}`, type } });
}

export function createRole(
  prisma: PrismaService,
  key: string,
  permissions: Permission[] = [],
  options: { isSystem?: boolean; requiresMfa?: boolean } = {},
) {
  return prisma.role.create({
    data: {
      key,
      name: key,
      isSystem: options.isSystem ?? false,
      requiresMfa: options.requiresMfa ?? false,
      permissions: { create: permissions.map((permission) => ({ permission })) },
    },
  });
}

/** An owner with two-step sign-in set up: the usual administrator in tests. */
export async function ownerSession(
  app: NestExpressApplication,
  prisma: PrismaService,
  username = 'owner',
): Promise<string> {
  await createUser(prisma, { username, roleKey: 'owner', requiresMfa: true });
  return signInWithMfa(app, username);
}
