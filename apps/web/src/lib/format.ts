import type { Locale } from '@bag-erp/shared';

/**
 * Number formatting locale for each UI language. Both group digits the way
 * Bangladesh writes money (12,50,000): Bangla with Bangla digits, English with
 * Latin digits. Plain `en` would print 1,250,000, which reads wrong here.
 */
const NUMBER_LOCALE: Record<Locale, string> = {
  bn: 'bn-BD',
  en: 'en-IN',
};

const moneyFormatters = new Map<Locale, Intl.NumberFormat>();
const numberFormatters = new Map<Locale, Intl.NumberFormat>();

/** `amount` is a decimal string or number of taka, e.g. "1250.5". */
export function formatMoney(amount: number | string, locale: Locale): string {
  let formatter = moneyFormatters.get(locale);
  if (!formatter) {
    formatter = new Intl.NumberFormat(NUMBER_LOCALE[locale], {
      style: 'currency',
      currency: 'BDT',
      currencyDisplay: 'narrowSymbol',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    moneyFormatters.set(locale, formatter);
  }
  // Intl accepts decimal strings exactly; converting through Number would
  // lose precision on large amounts.
  return formatter.format(amount as Intl.StringNumericLiteral);
}

export function formatNumber(value: number, locale: Locale): string {
  let formatter = numberFormatters.get(locale);
  if (!formatter) {
    formatter = new Intl.NumberFormat(NUMBER_LOCALE[locale]);
    numberFormatters.set(locale, formatter);
  }
  return formatter.format(value);
}

/** "2 hours 5 minutes" / "২ ঘণ্টা ৫ মিনিট", from a number of seconds. */
export function formatDuration(totalSeconds: number, locale: Locale): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const parts: Array<[number, 'hour' | 'minute' | 'second']> =
    hours > 0
      ? [
          [hours, 'hour'],
          [minutes, 'minute'],
        ]
      : minutes > 0
        ? [
            [minutes, 'minute'],
            [seconds, 'second'],
          ]
        : [[seconds, 'second']];

  return parts
    .map(([value, unit]) =>
      new Intl.NumberFormat(NUMBER_LOCALE[locale], {
        style: 'unit',
        unit,
        unitDisplay: 'long',
      }).format(value),
    )
    .join(' ');
}
