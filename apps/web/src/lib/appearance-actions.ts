'use server';

import { cookies } from 'next/headers';
import { APPEARANCE_COOKIE, formatAppearanceCookie, readAppearanceCookie } from './appearance';

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

/** Remembers the look for the next page the server draws. */
export async function rememberAppearance(value: string): Promise<void> {
  // A server action is a public endpoint: never trust its argument. Only a
  // well-formed value is kept; anything else would read as the default anyway.
  const look = readAppearanceCookie(value);
  if (formatAppearanceCookie(look) !== value) {
    return;
  }
  const cookieStore = await cookies();
  cookieStore.set(APPEARANCE_COOKIE, value, {
    path: '/',
    maxAge: ONE_YEAR_SECONDS,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
  });
}
