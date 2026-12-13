import { authenticationStoreContract } from '@nestjs/authentication/testing';
import { PrismaAuthStore } from '../src/modules/auth/prisma-auth.store.js';
import { createTestApp, resetDatabase, type TestApp } from './support/app.js';

/**
 * @nestjs/authentication ships the rules its stores must follow as tests:
 * sessions, and second factors (one-use codes, the lockout count). Running them against the real store on PostgreSQL, races included,
 * is what makes it safe to keep sessions in our own table.
 */
describe('PrismaAuthStore (package contract)', () => {
  let context: TestApp;

  beforeAll(async () => {
    context = await createTestApp();
    await resetDatabase(context.prisma);
  });

  afterAll(async () => {
    await context.app.close();
  });

  const cases = authenticationStoreContract(
    () => {
      const store = context.app.get(PrismaAuthStore);
      return { sessions: store, mfa: store };
    },
    { contracts: ['sessions', 'mfa'], concurrent: true },
  );

  it('has cases to run', () => {
    expect(cases.length).toBeGreaterThan(0);
  });

  it.each(cases.map((testCase) => [testCase.name, testCase] as const))(
    '%s',
    async (_, testCase) => {
      await testCase.run();
    },
  );
});
