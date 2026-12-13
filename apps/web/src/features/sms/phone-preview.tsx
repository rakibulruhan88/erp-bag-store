import { countSegments } from '@bag-erp/shared';
import { useTranslations } from 'next-intl';

/**
 * The message as a phone shows it, with how many SMS it takes: Bangla and
 * other Unicode text holds 70 characters per SMS, plain text 160.
 */
export function PhonePreview({
  title,
  label,
  text,
}: {
  title: string;
  label: string;
  text: string;
}) {
  const t = useTranslations('sms');
  const length = countSegments(text);
  return (
    <aside className="space-y-2 lg:sticky lg:top-16">
      <p className="text-sm font-semibold">{title}</p>
      <div className="rounded-3xl border-4 border-topbar bg-background p-3">
        <p lang="en" className="mb-2 text-center text-2xs text-muted-foreground tabular-nums">
          {label}
        </p>
        <div className="max-w-11/12 rounded-2xl rounded-bl-sm bg-surface-hover px-3 py-2 text-control break-words whitespace-pre-wrap">
          {text || '…'}
        </div>
      </div>
      <p className="text-xs text-muted-foreground tabular-nums">
        {t('length', { characters: length.characters, segments: length.segments })}
        {' · '}
        {length.encoding === 'UNICODE' ? t('unicode') : t('gsm')}
      </p>
      {length.encoding === 'UNICODE' ? (
        <p className="text-xs text-warning">{t('unicodeWarn')}</p>
      ) : null}
    </aside>
  );
}
