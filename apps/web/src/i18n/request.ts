import { DEFAULT_LOCALE, isLocale } from '@bag-erp/shared';
import { cookies } from 'next/headers';
import { getRequestConfig } from 'next-intl/server';
import { LOCALE_COOKIE, TIME_ZONE } from './config';

/**
 * The language is a per-user preference kept in a cookie, not part of the
 * URL: links stay the same whichever language a colleague uses. From M1 the
 * preference also lives on the user's profile.
 */
export default getRequestConfig(async () => {
  const cookieStore = await cookies();
  const stored = cookieStore.get(LOCALE_COOKIE)?.value;
  const locale = isLocale(stored) ? stored : DEFAULT_LOCALE;

  return {
    locale,
    timeZone: TIME_ZONE,
    messages: (await import(`../messages/${locale}.json`)).default,
  };
});
