'use client';

import type { PriceChange } from '@bag-erp/shared';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Dialog } from '@/components/ui/dialog';
import { browserApi } from '@/lib/browser-api';
import { formatMoney } from '@/lib/format';

/** Every price a variant has had: when, from what to what, by whom and why. */
export function PriceHistoryDialog({
  variantId,
  title,
  onClose,
}: {
  variantId: string;
  title: string;
  onClose: () => void;
}) {
  const t = useTranslations();
  const format = useFormatter();
  const locale = useLocale();
  const [changes, setChanges] = useState<PriceChange[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let stale = false;
    browserApi
      .GET('/api/v1/catalog/variants/{id}/price-history', { params: { path: { id: variantId } } })
      .then(({ data }) => {
        if (stale) {
          return;
        }
        if (data) {
          setChanges(data.changes);
        } else {
          setFailed(true);
        }
      })
      .catch(() => {
        if (!stale) {
          setFailed(true);
        }
      });
    return () => {
      stale = true;
    };
  }, [variantId]);

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
      title={`${t('products.history')}: ${title}`}
      className="max-w-xl"
    >
      <div className="min-h-24 overflow-y-auto p-4">
        {failed ? (
          <p className="text-danger">{t('errors.UNEXPECTED')}</p>
        ) : changes === null ? (
          <p className="text-muted-foreground">{t('common.working')}</p>
        ) : changes.length === 0 ? (
          <p className="text-muted-foreground">{t('products.historyEmpty')}</p>
        ) : (
          <ul className="space-y-3">
            {changes.map((change) => (
              <li key={change.id}>
                <p className="flex flex-wrap items-baseline gap-x-2">
                  <span className="font-medium">
                    {change.kind === 'RETAIL'
                      ? t('products.kindRetail')
                      : change.kind === 'WHOLESALE'
                        ? t('products.kindWholesale')
                        : t('products.kindMinimum')}
                  </span>
                  <span className="tabular-nums">
                    {change.oldPrice
                      ? `${formatMoney(change.oldPrice, locale)} → `
                      : `${t('products.historyFirst')}: `}
                    {change.newPrice
                      ? formatMoney(change.newPrice, locale)
                      : t('products.historyRemoved')}
                  </span>
                </p>
                <p className="text-xs text-muted-foreground">
                  {[
                    format.dateTime(new Date(change.changedAt), {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    }),
                    change.changedBy?.fullName,
                    change.reason,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Dialog>
  );
}
