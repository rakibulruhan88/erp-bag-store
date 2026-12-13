'use client';

import type { StockLocation } from '@bag-erp/shared';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { FormError } from '@/components/ui/form-error';
import { explain } from '@/features/purchasing/explain';
import { browserApi } from '@/lib/browser-api';
import { formatNumber } from '@/lib/format';
import type { CartLine } from './cart';

interface Found {
  locations: StockLocation[];
  quantities: Record<string, number>;
}

/**
 * The item is short at this store: see which place has it and ask for what
 * is missing, without leaving the counter. The asked store is told at once.
 */
export function OtherStoresDialog({
  line,
  storeId,
  short,
  onClose,
}: {
  line: CartLine;
  storeId: string;
  /** How many more are needed than this store has. */
  short: number;
  onClose: () => void;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const [found, setFound] = useState<Found | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [asked, setAsked] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    browserApi
      .GET('/api/v1/inventory/products/{id}', { params: { path: { id: line.productId } } })
      .then(({ data }) => {
        if (current && data) {
          setFound({
            locations: data.locations,
            quantities:
              data.variants.find((variant) => variant.variantId === line.variantId)?.quantities ??
              {},
          });
        }
      })
      .catch(() => current && setFailure(t('errors.UNEXPECTED')));
    return () => {
      current = false;
    };
  }, [line.productId, line.variantId, t]);

  async function ask(place: StockLocation, count: number) {
    setPending(place.id);
    setFailure(null);
    try {
      const { data, error } = await browserApi.POST('/api/v1/stock-transfers', {
        body: {
          kind: 'INSTANT',
          fromLocationId: place.id,
          toLocationId: storeId,
          note: null,
          lines: [{ variantId: line.variantId, quantity: count }],
        },
      });
      if (data) {
        setAsked(t('pos.asked', { number: data.number, place: place.name }));
      } else {
        setFailure(explain(t, error));
      }
    } catch {
      setFailure(t('errors.UNEXPECTED'));
    }
    setPending(null);
  }

  const others = (found?.locations ?? [])
    .filter((place) => place.id !== storeId)
    .map((place) => ({ place, count: found?.quantities[place.id] ?? 0 }))
    .filter((row) => row.count > 0)
    .sort((a, b) => b.count - a.count);

  return (
    <Dialog
      open
      onOpenChange={(next) => !next && onClose()}
      title={t('pos.otherStoresTitle', { name: line.name })}
      footer={<Button onClick={onClose}>{t('common.close')}</Button>}
    >
      <div className="space-y-3 p-4">
        <p className="text-muted-foreground">
          {line.kind}{' '}
          <span lang="en" className="whitespace-nowrap tabular-nums">
            {line.sku}
          </span>
          <span className="ml-2 font-medium text-danger">
            {t('pos.need', { count: formatNumber(short, locale) })}
          </span>
        </p>
        {failure ? <FormError>{failure}</FormError> : null}
        {asked ? (
          <p role="status" className="rounded-md bg-success-subtle px-3 py-2 text-success">
            {asked}
          </p>
        ) : found === null ? (
          <p className="text-muted-foreground">{t('labels.searching')}</p>
        ) : others.length === 0 ? (
          <p className="text-muted-foreground">{t('pos.nowhere')}</p>
        ) : (
          <ul className="divide-y divide-border rounded-md border border-border">
            {others.map(({ place, count }) => {
              const take = Math.min(count, short);
              return (
                <li key={place.id} className="flex items-center gap-3 px-3 py-2.5">
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{place.name}</span>
                    <span className="block text-xs text-muted-foreground tabular-nums">
                      {t('pos.has', { count: formatNumber(count, locale) })}
                    </span>
                  </span>
                  <Button
                    size="sm"
                    variant={others[0]?.place.id === place.id ? 'primary' : 'secondary'}
                    disabled={pending !== null}
                    onClick={() => void ask(place, take)}
                  >
                    {pending === place.id
                      ? t('transfers.asking')
                      : t('pos.ask', { place: place.name, count: formatNumber(take, locale) })}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Dialog>
  );
}
