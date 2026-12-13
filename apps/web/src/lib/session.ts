import 'server-only';
import { hasPermission, type AuthUser, type Permission } from '@bag-erp/shared';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { serverApi } from './api';

/** The session cookie @nestjs/authentication sets. Its value is opaque to the web app. */
export const SESSION_COOKIE = '__Host-sid';

/**
 * Set to the user's id when they choose "Skip for now" on the two-step setup.
 * It only stops the web app asking again until the browser closes; two-step
 * sign-in is optional, so it guards nothing.
 */
export const MFA_SKIP_COOKIE = 'mfa-skip';

/**
 * The signed-in user, or `null`. Cached for the length of one request, so a
 * layout and its page can both ask without calling the API twice.
 */
export const getCurrentUser = cache(async (): Promise<AuthUser | null> => {
  try {
    const api = await serverApi();
    const { data } = await api.GET('/api/v1/auth/me');
    return (data as AuthUser | undefined) ?? null;
  } catch {
    return null;
  }
});

/** The signed-in user. Sends anyone else to the sign-in page. */
export async function requireUser(): Promise<AuthUser> {
  const user = await getCurrentUser();
  if (!user) {
    redirect('/login');
  }
  if (user.mustChangePassword) {
    redirect('/change-password');
  }
  if (user.mfa.required && !user.mfa.enrolled) {
    const skipped = (await cookies()).get(MFA_SKIP_COOKIE)?.value === user.id;
    if (!skipped) {
      redirect('/two-factor');
    }
  }
  return user;
}

/**
 * Whether the user may see a screen. Hiding a screen is a courtesy to the
 * user: the API checks the same permission again on every request.
 */
export async function userCan(permission: Permission): Promise<boolean> {
  return hasPermission(await requireUser(), permission);
}
