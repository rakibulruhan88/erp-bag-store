'use client';

import type { BusinessProfile } from '@bag-erp/shared';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { FormError } from '@/components/ui/form-error';
import { errorKeyOf, type ErrorKey } from '@/lib/api-error';
import { browserApi } from '@/lib/browser-api';
import { useLeaveGuard } from '@/lib/use-leave-guard';

/** The business's name and contacts, as printed on labels and receipts. */
export function BusinessProfileForm({ profile }: { profile: BusinessProfile }) {
  const t = useTranslations();
  const router = useRouter();
  const [failure, setFailure] = useState<ErrorKey | null>(null);
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [dirty, setDirty] = useState(false);
  const leaveGuard = useLeaveGuard(dirty);

  // After the event, so the box keeps what was typed.
  const changed = () =>
    setTimeout(() => {
      setState('idle');
      setDirty(true);
    });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? '').trim();
    setState('saving');
    setFailure(null);
    try {
      const { data, error } = await browserApi.PUT('/api/v1/settings/business', {
        body: { name: text('name'), phone: text('phone'), address: text('address') },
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
      <Field
        label={t('settings.businessName')}
        hint={t('settings.businessNameHint')}
        name="name"
        defaultValue={profile.name}
        maxLength={60}
        autoComplete="organization"
      />
      <Field
        label={t('settings.phone')}
        name="phone"
        inputMode="tel"
        defaultValue={profile.phone}
        maxLength={30}
      />
      <Field
        label={t('settings.address')}
        name="address"
        defaultValue={profile.address}
        maxLength={200}
      />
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
