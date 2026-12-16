'use client';

import { readAmount, readCount } from '@bag-erp/shared';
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
import { useLeaveGuard } from '@/lib/use-leave-guard';

/** As far as the API lets goods come back. */
const MAX_RETURN_DAYS = 365;

/** The receipt's last line, the drawer alert and how long goods can come back. */
export function SalesSettingsForm({ settings }: { settings: SalesSettings }) {
  const t = useTranslations();
  const router = useRouter();
  const [failure, setFailure] = useState<ErrorKey | null>(null);
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [dirty, setDirty] = useState(false);
  /** Boxes whose text cannot be read, named where they are. */
  const [bad, setBad] = useState<{ cashAlert?: boolean; returnDays?: boolean }>({});
  const leaveGuard = useLeaveGuard(dirty);

  // After the event, so the box keeps what was typed.
  const changed = () =>
    setTimeout(() => {
      setState('idle');
      setDirty(true);
      setBad({});
    });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const footer = String(form.get('footer') ?? '').trim();
    const alertText = String(form.get('cashAlert') ?? '').trim();
    const alert = readAmount(alertText);
    const daysText = String(form.get('returnDays') ?? '').trim();
    const days = daysText === '' ? null : readCount(daysText);
    const unread = {
      cashAlert: alert === null && alertText !== '',
      returnDays: daysText !== '' && (days === null || days > MAX_RETURN_DAYS),
    };
    if (unread.cashAlert || unread.returnDays) {
      setBad(unread);
      return;
    }
    setState('saving');
    setFailure(null);
    try {
      const { data, error } = await browserApi.PUT('/api/v1/settings/sales', {
        body: {
          receiptFooter: footer,
          cashAlert: alert,
          returnDays: days,
        },
      });
      if (data) {
        setState('saved');
        setDirty(false);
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
    <form onSubmit={submit} onChange={changed} className="space-y-3.5" noValidate>
      {leaveGuard}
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
          error={bad.cashAlert ? t('settings.cashAlertBad') : null}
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
          error={bad.returnDays ? t('settings.returnDaysBad') : null}
          name="returnDays"
          inputMode="numeric"
          defaultValue={settings.returnDays ?? ''}
          className="text-right tabular-nums"
        />
      </div>
      <div className="flex items-center gap-3">
        <Button
          type="submit"
          variant="primary"
          disabled={state === 'saving' || !dirty}
          className="min-w-24"
        >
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
