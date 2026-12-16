import { z } from 'zod';
import { userAppearanceSchema } from './appearance.js';
import { LOCALES } from './locales.js';
import { ALL_PERMISSIONS, type Permission } from './permissions.js';

export const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]{2,31}$/;

/**
 * The sign-in cookie. Named after this app, not the library's default
 * "__Host-sid": browsers share localhost cookies across ports, so two apps
 * on one machine with the same name would keep signing each other out.
 */
export const SESSION_COOKIE = '__Host-bagerp-sid';

export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;

/** How a username is stored and compared: trimmed and lowercase. */
export function normalizeUsername(value: string): string {
  return value.trim().normalize('NFC').toLowerCase();
}

// Sign-in does not enforce the username or password rules: an account made
// under an older rule must still be able to sign in. It only caps the sizes.
export const signInSchema = z.object({
  username: z.string().min(1).max(64),
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
});
export type SignInInput = z.infer<typeof signInSchema>;

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(PASSWORD_MAX_LENGTH),
  newPassword: z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH),
});
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

/**
 * A person's own settings. Send only what changes; for the appearance
 * fields `null` means "back to the business default".
 */
export const preferencesSchema = z
  .object({
    locale: z.enum(LOCALES),
    ...userAppearanceSchema.shape,
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, 'Nothing to change');
export type PreferencesInput = z.infer<typeof preferencesSchema>;

export const PASSWORD_PROBLEMS = [
  'TOO_SHORT',
  'TOO_LONG',
  'CONTAINS_USERNAME',
  'TOO_COMMON',
] as const;
export type PasswordProblem = (typeof PASSWORD_PROBLEMS)[number];

// Passwords that attackers try first. Checked case-insensitively.
const COMMON_PASSWORDS = new Set([
  '1234567890',
  '0123456789',
  '12345678910',
  '123456789a',
  'qwertyuiop',
  'password123',
  'password1234',
  'passw0rd123',
  'iloveyou123',
  'admin12345',
  'welcome123',
  'bangladesh',
  'bangladesh1',
  'bangladesh123',
  'abcdefghij',
  'abc1234567',
  '1q2w3e4r5t',
  'qwerty12345',
  '1111111111',
  '0000000000',
]);

/**
 * Why a new password is not acceptable, or `[]` when it is. Length matters
 * most, so there are no "one symbol, one capital" rules: they push people to
 * predictable patterns without making passwords harder to guess.
 */
export function passwordProblems(password: string, username?: string): PasswordProblem[] {
  const problems: PasswordProblem[] = [];
  if (password.length < PASSWORD_MIN_LENGTH) {
    problems.push('TOO_SHORT');
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    problems.push('TOO_LONG');
  }
  const lower = password.toLowerCase();
  if (username && username.length >= 3 && lower.includes(normalizeUsername(username))) {
    problems.push('CONTAINS_USERNAME');
  }
  if (COMMON_PASSWORDS.has(lower)) {
    problems.push('TOO_COMMON');
  }
  return problems;
}

const grantSchema = z.object({
  role: z.object({ key: z.string(), name: z.string() }),
  /** `null` means the role applies at every location. */
  location: z.object({ id: z.string(), code: z.string(), name: z.string() }).nullable(),
  permissions: z.array(z.enum(ALL_PERMISSIONS as [Permission, ...Permission[]])),
});
export type Grant = z.infer<typeof grantSchema>;

/** The signed-in user, as the API describes them to the web app. */
export const authUserSchema = z.object({
  id: z.string(),
  username: z.string(),
  fullName: z.string(),
  locale: z.enum(LOCALES),
  /** Their own look; what is `null` comes from the business's appearance settings. */
  appearance: userAppearanceSchema,
  mustChangePassword: z.boolean(),
  mfa: z.object({
    /**
     * One of the user's roles asks for two-factor sign-in: the user is asked to
     * set it up at sign-in, and may skip it (the owner's decision, 2026-12-13).
     */
    required: z.boolean(),
    /** The user has a working authenticator app. */
    enrolled: z.boolean(),
    /** This session gave the code from that app. */
    verified: z.boolean(),
  }),
  grants: z.array(grantSchema),
});
export type AuthUser = z.infer<typeof authUserSchema>;

/**
 * Whether the user holds a permission: at `locationId` when given (a grant
 * with no location counts everywhere), otherwise at any location at all.
 */
export function hasPermission(
  user: Pick<AuthUser, 'grants'>,
  permission: Permission,
  locationId?: string,
): boolean {
  return user.grants.some(
    (grant) =>
      grant.permissions.includes(permission) &&
      (locationId === undefined || grant.location === null || grant.location.id === locationId),
  );
}

/** Every permission the user holds somewhere, for showing or hiding menus. */
export function permissionsOf(user: Pick<AuthUser, 'grants'>): Permission[] {
  return [...new Set(user.grants.flatMap((grant) => grant.permissions))];
}

/**
 * What a sign-in (or its second step) answers: either the user is in, or the
 * password was right and a code from their authenticator app is still needed.
 */
export const signInResultSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('signed_in'), user: authUserSchema }),
  z.object({ status: z.literal('mfa_required') }),
]);
export type SignInResult = z.infer<typeof signInResultSchema>;

const totpCode = z
  .string()
  .transform((value) => value.replace(/\s+/g, ''))
  .pipe(z.string().regex(/^\d{6}$/, 'Enter the 6-digit code'));

export const mfaCodeSchema = z.object({ code: totpCode });
export type MfaCodeInput = z.infer<typeof mfaCodeSchema>;

/** The second step of signing in: a code from the app, or a recovery code. */
export const mfaVerifySchema = z
  .object({
    code: totpCode.optional(),
    recoveryCode: z.string().trim().min(6).max(64).optional(),
  })
  .refine((value) => (value.code === undefined) !== (value.recoveryCode === undefined), {
    message: 'Send either a code or a recovery code',
  });
export type MfaVerifyInput = z.infer<typeof mfaVerifySchema>;

export const mfaEnrollmentSchema = z.object({
  /** For people who type the key instead of scanning. */
  secret: z.string(),
  /** `otpauth://` address the web app draws as a QR code. */
  uri: z.string(),
});
export type MfaEnrollment = z.infer<typeof mfaEnrollmentSchema>;

/** Shown once, at the moment they are created. */
export const recoveryCodesSchema = z.object({ recoveryCodes: z.array(z.string()) });
export type RecoveryCodes = z.infer<typeof recoveryCodesSchema>;

export const mfaStatusSchema = z.object({
  required: z.boolean(),
  enrolled: z.boolean(),
  recoveryCodesLeft: z.number().int().nonnegative(),
});
export type MfaStatus = z.infer<typeof mfaStatusSchema>;

export const sessionInfoSchema = z.object({
  id: z.string(),
  createdAt: z.string(),
  lastActiveAt: z.string(),
  userAgent: z.string().nullable(),
  ip: z.string().nullable(),
  /** The session of the browser asking. */
  current: z.boolean(),
});
export type SessionInfo = z.infer<typeof sessionInfoSchema>;

export const sessionListSchema = z.object({ sessions: z.array(sessionInfoSchema) });
export type SessionList = z.infer<typeof sessionListSchema>;

export const sessionIdSchema = z.string().regex(/^[A-Za-z0-9_-]{16,128}$/);
