import { z } from 'zod';
import type { AuthUser } from './auth.js';
import { ALL_PERMISSIONS, PERMISSIONS, type Permission } from './permissions.js';

/**
 * Permissions too powerful to hold behind a password alone. A role that
 * includes one always requires two-step sign-in, whatever its checkbox says.
 */
export const MFA_BOUND_PERMISSIONS: readonly Permission[] = [
  PERMISSIONS.USER_MANAGE,
  PERMISSIONS.ROLE_MANAGE,
  PERMISSIONS.SESSION_MANAGE,
  PERMISSIONS.STOCK_APPROVE,
  PERMISSIONS.STOCK_OPENING,
  PERMISSIONS.SETTINGS_MANAGE,
  PERMISSIONS.PURCHASE_VOID,
  PERMISSIONS.SUPPLIER_PAY,
];

export function roleNeedsMfa(permissions: readonly string[]): boolean {
  return permissions.some((permission) =>
    (MFA_BOUND_PERMISSIONS as readonly string[]).includes(permission),
  );
}

/** Whether the user holds a permission everywhere, not just at some location. */
export function hasGlobalPermission(
  user: Pick<AuthUser, 'grants'>,
  permission: Permission,
): boolean {
  return user.grants.some(
    (grant) => grant.location === null && grant.permissions.includes(permission),
  );
}

/**
 * Where the user holds a permission: `'all'` for a grant with no location,
 * otherwise the ids of the locations it is held at (possibly none).
 */
export function locationsWithPermission(
  user: Pick<AuthUser, 'grants'>,
  permission: Permission,
): 'all' | string[] {
  if (hasGlobalPermission(user, permission)) {
    return 'all';
  }
  return [
    ...new Set(
      user.grants
        .filter((grant) => grant.location !== null && grant.permissions.includes(permission))
        .map((grant) => grant.location?.id ?? ''),
    ),
  ];
}

const permission = z.enum(ALL_PERMISSIONS as [Permission, ...Permission[]]);

export const saveRoleSchema = z.object({
  name: z.string().trim().min(2).max(100),
  permissions: z
    .array(permission)
    .max(ALL_PERMISSIONS.length)
    .transform((items) => [...new Set(items)]),
  requiresMfa: z.boolean(),
});
export type SaveRoleInput = z.infer<typeof saveRoleSchema>;

export const managedRoleSchema = z.object({
  id: z.uuid(),
  key: z.string(),
  name: z.string(),
  /** Built in. Its permissions follow the software and cannot be edited. */
  isSystem: z.boolean(),
  requiresMfa: z.boolean(),
  permissions: z.array(permission),
  userCount: z.number().int().nonnegative(),
  /** Most discount a holder may give on one sale; `null` in a field: no limit. */
  discountLimit: z.object({ percent: z.string().nullable(), amount: z.string().nullable() }),
});
export type ManagedRole = z.infer<typeof managedRoleSchema>;

export const managedRoleListSchema = z.object({ roles: z.array(managedRoleSchema) });

/**
 * A role's discount limit. Changeable on built-in roles too: the shop decides
 * how much its cashiers may take off, not the software.
 */
export const roleDiscountLimitSchema = z.object({
  percent: z
    .string()
    .trim()
    .regex(/^\d{1,3}(\.\d{1,2})?$/, 'Enter a share such as 5 or 12.5')
    .refine((value) => Number(value) <= 100, 'At most 100')
    .nullable(),
  amount: z
    .string()
    .trim()
    .regex(/^\d{1,12}(\.\d{1,2})?$/, 'Enter an amount such as 200')
    .nullable(),
});
export type RoleDiscountLimitInput = z.infer<typeof roleDiscountLimitSchema>;
