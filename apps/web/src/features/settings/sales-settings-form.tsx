'use client';

import { cleanAmount, readCount } from '@bag-erp/shared';
import type { SalesSettings } from '@bag-erp/shared';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { FormError } from '@/components/ui/form-error';
import { Textarea } from '@/components/ui/textarea';
import { errorKeyOf, type ErrorKey } from '@/lib/api-error';
import { browserApi } from '@/lib/browser-api';

/** The line at the foot of every receipt, such as the exchange rules. */
export function SalesSettingsForm({ settings }: { settings: SalesSettings }) {
  const t = useTranslations();
  const router = useRouter();
  const [failure, setFailure] = useState<ErrorKey | null>(null);
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const footer = String(form.get('footer') ?? '').trim();
    const alert = cleanAmount(String(form.get('cashAlert') ?? ''));
    const daysText = String(form.get('returnDays') ?? '').trim();
    const days = daysText === '' ? null : readCount(daysText);
    if (days === null && daysText !== '') {
      setFailure('VALIDATION_FAILED');
      return;
    }
    setState('saving');
    setFailure(null);
    try {
      const { data, error } = await browserApi.PUT('/api/v1/settings/sales', {
        body: {
          receiptFooter: footer,
          cashAlert: alert === '' ? null : alert,
          returnDays: days,
        },
      });
      if (data) {
        setState('saved');
        router.refresh();
        return;
      }
      setFailure(errorKeyOf(error));
    } catch {
      setFailure('UNEXPECTED');
    }
    setState('idle');
  }

  return (
    <form onSubmit={submit} onChange={() => setState('idle')} className="space-y-3.5" noValidate>
      {failure ? <FormError>{t(`errors.${failure}`)}</FormError> : null}
      <label className="block space-y-1">
        <span className="block text-control">{t('settings.receiptFooter')}</span>
        <Textarea
          name="footer"
          defaultValue={settings.receiptFooter}
          placeholder={t('settings.receiptFooterPlaceholder')}
          maxLength={300}
          rows={2}
        />
      </label>
      <div className="max-w-xs">
        <Field
          label={t('settings.cashAlert')}
          hint={t('settings.cashAlertHint')}
          name="cashAlert"
          inputMode="decimal"
          defaultValue={settings.cashAlert ?? ''}
          className="text-right tabular-nums"
        />
      </div>
      <div className="max-w-xs">
        <Field
          label={t('settings.returnDays')}
          hint={t('settings.returnDaysHint')}
          name="returnDays"
          inputMode="numeric"
          defaultValue={settings.returnDays ?? ''}
          className="text-right tabular-nums"
        />
      </div>
      <div className="flex items-center gap-3">
        <Button type="submit" variant="primary" disabled={state === 'saving'}>
          {state === 'saving' ? t('common.saving') : t('common.save')}
        </Button>
        {state === 'saved' ? (
          <span role="status" className="animate-fade-in text-success">
            {t('common.saved')}
          </span>
        ) : null}
      </div>
    </form>
  );
}
