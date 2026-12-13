import {
  type CanActivate,
  type ExecutionContext,
  HttpStatus,
  Injectable,
  Logger,
} from '@nestjs/common';
import { AuthenticationGuard } from '@nestjs/authentication';
import { Reflector } from '@nestjs/core';
import {
  hasGlobalPermission,
  hasPermission,
  type AuthUser,
  type Permission,
} from '@bag-erp/shared';
import { rejection } from '../../common/errors/reject.js';
import {
  ALLOW_PASSWORD_CHANGE_PENDING,
  AUTHENTICATED_ONLY,
  PUBLIC_ROUTE,
  REQUIRED_GLOBAL_PERMISSIONS,
  REQUIRED_PERMISSIONS,
  SECOND_STEP,
} from './access.decorators.js';

/**
 * The one global access guard: first who the caller is, then what they may do.
 *
 * It runs the package's AuthenticationGuard itself instead of registering it
 * as a second global guard. Two global guards run in an order Nest decides,
 * and a permission check that ran first would see no user at all; calling one
 * from the other makes the order a fact of this file.
 *
 * It denies by default. A route that declares none of `@PublicRoute()`,
 * `@RequirePermissions()`, `@RequireGlobalPermissions()` and
 * `@AuthenticatedOnly()` is refused, so forgetting
 * a decorator closes a route instead of opening it.
 */
@Injectable()
export class PermissionsGuard implements CanActivate {
  private readonly logger = new Logger(PermissionsGuard.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly authenticationGuard: AuthenticationGuard,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    // Answers 401 itself unless the route is public or the caller is signed in.
    if (!(await this.authenticationGuard.canActivate(context))) {
      return false;
    }

    const targets = [context.getHandler(), context.getClass()];
    const route = `${context.getClass().name}.${context.getHandler().name}`;

    // The authentication guard leaves the user on the request.
    // (AuthenticationContext is not usable here: it opens only around the handler.)
    const { user } = context.switchToHttp().getRequest<{ user?: AuthUser | null }>();
    if (!user) {
      if (this.reflector.getAllAndOverride<boolean>(PUBLIC_ROUTE, targets)) {
        return true;
      }
      // A route used the package's bare @Public() instead of @PublicRoute().
      this.logger.error(`${route} was reached without a user and is not a public route`);
      throw rejection(HttpStatus.UNAUTHORIZED, 'UNAUTHENTICATED', 'Sign in to continue');
    }

    const allowPending = this.reflector.getAllAndOverride<boolean>(
      ALLOW_PASSWORD_CHANGE_PENDING,
      targets,
    );
    if (user.mustChangePassword && !allowPending) {
      throw rejection(
        HttpStatus.FORBIDDEN,
        'PASSWORD_CHANGE_REQUIRED',
        'Change your password before using the system',
      );
    }

    // Two-factor sign-in is optional, but whoever has it gives the code first.
    if (
      this.reflector.getAllAndOverride<boolean>(SECOND_STEP, targets) &&
      user.mfa.enrolled &&
      !user.mfa.verified
    ) {
      throw rejection(
        HttpStatus.UNAUTHORIZED,
        'MFA_REQUIRED',
        'Enter the code from your authenticator app first',
      );
    }

    const denied = () =>
      rejection(HttpStatus.FORBIDDEN, 'PERMISSION_DENIED', 'You do not have permission');

    const requiredGlobally = this.reflector.getAllAndOverride<Permission[] | undefined>(
      REQUIRED_GLOBAL_PERMISSIONS,
      targets,
    );
    if (requiredGlobally && requiredGlobally.length > 0) {
      if (!requiredGlobally.every((permission) => hasGlobalPermission(user, permission))) {
        throw denied();
      }
      return true;
    }

    const required = this.reflector.getAllAndOverride<Permission[] | undefined>(
      REQUIRED_PERMISSIONS,
      targets,
    );
    if (required && required.length > 0) {
      const missing = required.filter((permission) => !hasPermission(user, permission));
      if (missing.length > 0) {
        throw rejection(HttpStatus.FORBIDDEN, 'PERMISSION_DENIED', 'You do not have permission');
      }
      return true;
    }

    if (this.reflector.getAllAndOverride<boolean>(AUTHENTICATED_ONLY, targets)) {
      return true;
    }

    this.logger.error(`${route} declares no access rule and was refused`);
    throw rejection(HttpStatus.FORBIDDEN, 'PERMISSION_DENIED', 'You do not have permission');
  }
}
