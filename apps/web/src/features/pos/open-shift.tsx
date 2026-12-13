'use client';

import type { PosContext, Shift } from '@bag-erp/shared';
import { useLocale, useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { FormError } from '@/components/ui/form-error';
import { Select } from '@/components/ui/select';
import { explain } from '@/features/purchasing/explain';
import { browserApi } from '@/lib/browser-api';
import { formatMoney } from '@/lib/format';
import { moneyOf } from './cart';

/** Before the first sale: count the cash into the drawer. */
export function OpenShift({
  context,
  closed,
  onOpened,
}: {
  context: PosContext;
  /** The shift just closed here, to show how it ended. */
  closed: Shift | null;
  onOpened: (storeId: string) => void;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const [store, setStore] = useState(context.store?.id ?? '');
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function open(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cash = moneyOf(String(new FormData(event.currentTarget).get('cash') ?? ''));
    if (cash === null) {
      setFailure(t('pos.problems.BAD_AMOUNT'));
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      const { data, error } = await browserApi.POST('/api/v1/shifts', {
        body: { locationId: store, openingCash: cash },
      });
      if (data) {
        onOpened(store);
        return;
      }
      setFailure(explain(t, error));
    } catch {
      setFailure(t('errors.UNEXPECTED'));
    }
    setPending(false);
  }

  const difference = closed?.difference ? Number(closed.difference) : 0;

  return (
    <div className="flex flex-1 items-center justify-center p-4">
      <div className="w-full max-w-sm space-y-3">
        {closed ? (
          <Card className="p-4">
            <p className="font-semibold">{t('pos.closed', { number: closed.number })}</p>
            <p className="mt-0.5 text-muted-foreground">
              {t('pos.closedSummary', {
                count: closed.sales.count,
                total: formatMoney(closed.sales.total, locale),
              })}
            </p>
            {closed.difference !== null ? (
              <p
                className={
                  difference < 0
                    ? 'mt-2 font-medium text-danger'
                    : difference > 0
                      ? 'mt-2 font-medium text-warning'
                      : 'mt-2 font-medium text-success'
                }
              >
                {difference === 0
                  ? t('pos.balanced')
                  : `${difference < 0 ? t('pos.short') : t('pos.over')} ${formatMoney(
                      Math.abs(difference).toFixed(2),
                      locale,
                    )}`}
              </p>
            ) : null}
          </Card>
        ) : null}
        <Card className="p-6">
          {context.stores.length === 0 ? (
            <p className="text-muted-foreground">{t('pos.noStore')}</p>
          ) : (
            <form onSubmit={open} className="space-y-4" noValidate>
              <div>
                <h1 className="text-xl font-semibold tracking-tight">{t('pos.openTitle')}</h1>
                <p className="mt-1 text-muted-foreground">{t('pos.openBody')}</p>
              </div>
              {failure ? <FormError>{failure}</FormError> : null}
              {context.stores.length > 1 ? (
                <label className="block space-y-1">
                  <span className="block text-control">{t('pos.store')}</span>
                  <Select
                    value={store}
                    onChange={(event) => setStore(event.target.value)}
                    className="h-10"
                  >
                    {context.stores.map((place) => (
                      <option key={place.id} value={place.id}>
                        {place.name}
                      </option>
                    ))}
                  </Select>
                </label>
              ) : null}
              <Field
                label={t('pos.openingCash')}
                name="cash"
                inputMode="decimal"
                placeholder="0"
                className="h-10 text-right text-base tabular-nums"
                autoFocus
              />
              <Button
                type="submit"
                variant="primary"
                size="lg"
                className="h-10 w-full text-sm"
                disabled={pending || !store}
              >
                {pending ? t('pos.opening') : t('pos.open')}
              </Button>
            </form>
          )}
        </Card>
      </div>
    </div>
  );
}
