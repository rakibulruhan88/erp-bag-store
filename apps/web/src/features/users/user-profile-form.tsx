'use client';

import { LOCALES, type ManagedUser } from '@bag-erp/shared';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { FormError } from '@/components/ui/form-error';
import { Select } from '@/components/ui/select';
import { LOCALE_NAMES } from '@/i18n/config';
import { errorKeyOf, type ErrorKey } from '@/lib/api-error';
import { browserApi } from '@/lib/browser-api';

export function UserProfileForm({ user, editable }: { user: ManagedUser; editable: boolean }) {
  const t = useTranslations();
  const router = useRouter();
  const [failure, setFailure] = useState<ErrorKey | null>(null);
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const phone = String(form.get('phone') ?? '').trim();
    setState('saving');
    setFailure(null);
    try {
      const { data, error } = await browserApi.PATCH('/api/v1/users/{id}', {
        params: { path: { id: user.id } },
        body: {
          fullName: String(form.get('fullName') ?? ''),
          phone: phone || null,
          locale: form.get('locale') === 'bn' ? 'bn' : 'en',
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
      <div className="grid gap-3.5 sm:grid-cols-2">
        <Field label={t('users.username')} defaultValue={user.username} disabled />
        <Field
          label={t('users.fullName')}
          name="fullName"
          defaultValue={user.fullName}
          maxLength={100}
          disabled={!editable}
          required
        />
        <Field
          label={t('users.phone')}
          name="phone"
          inputMode="tel"
          defaultValue={user.phone ?? ''}
          maxLength={16}
          disabled={!editable}
        />
        <label className="block space-y-1">
          <span className="block">{t('users.language')}</span>
          <Select name="locale" defaultValue={user.locale} disabled={!editable}>
            {LOCALES.map((locale) => (
              <option key={locale} value={locale}>
                {LOCALE_NAMES[locale]}
              </option>
            ))}
          </Select>
        </label>
      </div>
      {editable ? (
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
      ) : null}
    </form>
  );
}
