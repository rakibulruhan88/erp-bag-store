import { errorKeyOf, type ErrorKey } from '@/lib/api-error';

/** Turns an error key into its message: `t` from `useTranslations()`. */
type Messages = (key: `errors.${ErrorKey}`) => string;

/** A refused request as one sentence: the reason, then any details the API sent. */
export function explain(t: Messages, error: unknown): string {
  const details = (error as { details?: string[] } | undefined)?.details ?? [];
  return [t(`errors.${errorKeyOf(error)}`), ...details].join(' ');
}
