import { HttpException, type ExecutionContext } from '@nestjs/common';
import type { AuthenticationGuard } from '@nestjs/authentication';
import { Reflector } from '@nestjs/core';
import { NO_USER_APPEARANCE, type AuthUser } from '@bag-erp/shared';
import { AuthenticatedOnly, SecondStepIfSetUp } from './access.decorators.js';
import { PermissionsGuard } from './permissions.guard.js';

class Routes {
  @AuthenticatedOnly()
  @SecondStepIfSetUp()
  sensitive(this: void): void {}
}

const user = (mfa: AuthUser['mfa']): AuthUser => ({
  id: '00000000-0000-0000-0000-000000000001',
  username: 'boss',
  fullName: 'Boss',
  locale: 'en',
  appearance: NO_USER_APPEARANCE,
  mustChangePassword: false,
  mfa,
  grants: [],
});

const contextFor = (signedIn: AuthUser): ExecutionContext =>
  ({
    getHandler: () => Routes.prototype.sensitive,
    getClass: () => Routes,
    switchToHttp: () => ({ getRequest: () => ({ user: signedIn }) }),
  }) as unknown as ExecutionContext;

describe('PermissionsGuard, second step', () => {
  const authenticated = {
    canActivate: () => Promise.resolve(true),
  } as unknown as AuthenticationGuard;
  const guard = new PermissionsGuard(new Reflector(), authenticated);

  it('lets a user who skipped two-factor sign-in through', async () => {
    await expect(
      guard.canActivate(contextFor(user({ required: true, enrolled: false, verified: false }))),
    ).resolves.toBe(true);
  });

  it('lets a user who gave the code through', async () => {
    await expect(
      guard.canActivate(contextFor(user({ required: true, enrolled: true, verified: true }))),
    ).resolves.toBe(true);
  });

  it('stops a user who has it set up but did not give the code', async () => {
    const attempt = guard.canActivate(
      contextFor(user({ required: false, enrolled: true, verified: false })),
    );
    await expect(attempt).rejects.toBeInstanceOf(HttpException);
    await expect(attempt).rejects.toMatchObject({ status: 401 });
  });
});
