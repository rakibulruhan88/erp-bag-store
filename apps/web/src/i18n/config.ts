import type { Locale } from '@bag-erp/shared';

export const LOCALE_COOKIE = 'locale';

export const TIME_ZONE = 'Asia/Dhaka';

/** How each language names itself, shown in the language menu. */
export const LOCALE_NAMES: Record<Locale, string> = {
  bn: 'বাংলা',
  en: 'English',
};
