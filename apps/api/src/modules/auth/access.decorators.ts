import { applyDecorators, SetMetadata } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import type { Permission } from '@bag-erp/shared';

export const PUBLIC_ROUTE = 'access:public';
export const REQUIRED_PERMISSIONS = 'access:permissions';
export const REQUIRED_GLOBAL_PERMISSIONS = 'access:global-permissions';
export const AUTHENTICATED_ONLY = 'access:authenticated-only';
export const ALLOW_PASSWORD_CHANGE_PENDING = 'access:allow-password-change-pending';
export const SECOND_STEP = 'access:second-step';

/**
 * The route needs every listed permission, at any location. A handler that
 * acts on one location must also check that location itself with
 * `hasPermission(user, permission, locationId)`.
 */
export const RequirePermissions = (...permissions: Permission[]) =>
  SetMetadata(REQUIRED_PERMISSIONS, permissions);

/**
 * The route needs every listed permission held everywhere, through a role
 * with no location. For things that belong to the whole business, such as
 * the product catalogue: running one store is not enough to change them.
 */
export const RequireGlobalPermissions = (...permissions: Permission[]) =>
  SetMetadata(REQUIRED_GLOBAL_PERMISSIONS, permissions);

/** The route is open to any signed-in user, whatever their role. */
export const AuthenticatedOnly = () => SetMetadata(AUTHENTICATED_ONLY, true);

/** The route stays usable while the user still has to change their password. */
export const AllowPasswordChangePending = () => SetMetadata(ALLOW_PASSWORD_CHANGE_PENDING, true);

/**
 * A sensitive change: whoever has two-factor sign-in set up must have given
 * the code in this session. Two-factor sign-in is optional (the owner chose to
 * let anyone skip it), so a user without it is not stopped; use this, not the
 * package's `Authenticate` with `mfa: true`, which would lock them out.
 */
export const SecondStepIfSetUp = () => SetMetadata(SECOND_STEP, true);

/**
 * The route needs no sign-in. Use this, never the package's bare `@Public()`:
 * it also tells PermissionsGuard the route is open on purpose, so that guard
 * can refuse every other request that reaches it without a user.
 */
export const PublicRoute = () => applyDecorators(Public(), SetMetadata(PUBLIC_ROUTE, true));
