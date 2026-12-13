import type { PageMeta } from '@bag-erp/shared';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { getLocale, getTranslations } from 'next-intl/server';
import { formatNumber } from '@/lib/format';
import { ButtonLink } from './button-link';

/**
 * "11–20 of 43" with previous and next. `params` are the filters in the
 * address, kept as they are while only the page changes.
 */
export async function Pagination({
  meta,
  path,
  params,
}: {
  meta: PageMeta;
  path: string;
  params: Record<string, string | undefined>;
}) {
  if (meta.totalItems === 0) {
    return null;
  }
  const [t, locale] = await Promise.all([getTranslations('common'), getLocale()]);

  const hrefFor = (page: number) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value) {
        query.set(key, value);
      }
    }
    if (page > 1) {
      query.set('page', String(page));
    }
    const text = query.toString();
    return text ? `${path}?${text}` : path;
  };

  const from = (meta.page - 1) * meta.pageSize + 1;
  const to = Math.min(meta.page * meta.pageSize, meta.totalItems);

  return (
    <div className="flex items-center justify-between gap-3 border-t border-border px-4 py-2.5">
      <p className="text-xs text-muted-foreground tabular-nums">
        {t('showing', {
          from: formatNumber(from, locale),
          to: formatNumber(to, locale),
          total: formatNumber(meta.totalItems, locale),
        })}
      </p>
      <div className="flex gap-1.5">
        {meta.page > 1 ? (
          <ButtonLink href={hrefFor(meta.page - 1)} size="icon" aria-label={t('previous')}>
            <ChevronLeft aria-hidden />
          </ButtonLink>
        ) : null}
        {meta.page < meta.totalPages ? (
          <ButtonLink href={hrefFor(meta.page + 1)} size="icon" aria-label={t('next')}>
            <ChevronRight aria-hidden />
          </ButtonLink>
        ) : null}
      </div>
    </div>
  );
}
