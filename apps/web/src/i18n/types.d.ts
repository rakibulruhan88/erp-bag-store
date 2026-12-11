import type { Locale } from '@bag-erp/shared';
import type messages from '../messages/en.json';

// Makes message keys and the locale type-checked everywhere next-intl is used.
declare module 'next-intl' {
  interface AppConfig {
    Locale: Locale;
    Messages: typeof messages;
  }
}
