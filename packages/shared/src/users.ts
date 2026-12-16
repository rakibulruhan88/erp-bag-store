import { z } from 'zod';
import { normalizeUsername, USERNAME_PATTERN } from './auth.js';
import { LOCALES } from './locales.js';
import { locationMarkSchema } from './location-marks.js';
import { paginationQuerySchema, pageSchema } from './pagination.js';

const id = z.uuid();

/** A role given to a user: at one location, or everywhere (`null`). */
export const roleAssignmentSchema = z.object({
  roleId: id,
  locationId: id.nullable(),
});
export type RoleAssignment = z.infer<typeof roleAssignmentSchema>;

const assignments = z
  .array(roleAssignmentSchema)
  .min(1, 'Give the user at least one role')
  .max(20)
  .refine(
    (items) =>
      new Set(items.map((item) => `${item.roleId}:${item.locationId}`)).size === items.length,
    { message: 'The same role is listed twice for one location' },
  );

const fullName = z.string().trim().min(2).max(100);
// Digits with an optional leading +: enough to catch typos, not a format police.
const phone = z
  .string()
  .trim()
  .regex(/^\+?[0-9]{6,15}$/, 'Enter a phone number using digits only');

export const createUserSchema = z.object({
  username: z
    .string()
    .transform(normalizeUsername)
    .pipe(
      z
        .string()
        .regex(
          USERNAME_PATTERN,
          'Use 3 to 32 lowercase letters, digits, dots, dashes or underscores',
        ),
    ),
  fullName,
  phone: phone.nullable().optional(),
  locale: z.enum(LOCALES),
  roles: assignments,
});
export type CreateUserInput = z.infer<typeof createUserSchema>;

export const updateUserSchema = z.object({
  fullName,
  phone: phone.nullable(),
  locale: z.enum(LOCALES),
});
export type UpdateUserInput = z.infer<typeof updateUserSchema>;

export const setUserRolesSchema = z.object({ roles: assignments });
export type SetUserRolesInput = z.infer<typeof setUserRolesSchema>;

export const USER_STATUSES = ['all', 'active', 'inactive'] as const;

export const userListQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().max(100).optional(),
  status: z.enum(USER_STATUSES).default('all'),
});
export type UserListQuery = z.infer<typeof userListQuerySchema>;

const userRoleSchema = z.object({
  role: z.object({ id, key: z.string(), name: z.string() }),
  location: z.object({ id, code: z.string(), name: z.string() }).nullable(),
});

/** A user as an administrator sees them. Never includes anything secret. */
export const managedUserSchema = z.object({
  id,
  username: z.string(),
  fullName: z.string(),
  phone: z.string().nullable(),
  locale: z.enum(LOCALES),
  isActive: z.boolean(),
  mustChangePassword: z.boolean(),
  mfaEnrolled: z.boolean(),
  /** Set while the account is locked after wrong passwords. */
  lockedUntil: z.string().nullable(),
  lastLoginAt: z.string().nullable(),
  createdAt: z.string(),
  roles: z.array(userRoleSchema),
});
export type ManagedUser = z.infer<typeof managedUserSchema>;

export const managedUserPageSchema = pageSchema(managedUserSchema);
export type ManagedUserPage = z.infer<typeof managedUserPageSchema>;

/**
 * A password the system made up for a new or reset account. Shown to the
 * administrator once, to pass on; the user must replace it at first sign-in.
 */
export const temporaryPasswordSchema = z.object({
  user: managedUserSchema,
  temporaryPassword: z.string(),
});
export type TemporaryPassword = z.infer<typeof temporaryPasswordSchema>;

export const locationSchema = z.object({
  id,
  code: z.string(),
  name: z.string(),
  type: z.enum(['HEAD_OFFICE', 'WAREHOUSE', 'FACTORY', 'STORE']),
  /** Its colour dot; `null` when none is set. */
  mark: locationMarkSchema.nullable(),
});
export type LocationInfo = z.infer<typeof locationSchema>;

export const locationListSchema = z.object({ locations: z.array(locationSchema) });
