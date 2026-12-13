'use client';

import { toLatinDigits } from '@bag-erp/shared';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { FormError } from '@/components/ui/form-error';
import { PasswordField } from '@/components/ui/password-field';
import { errorKeyOf, type ErrorKey } from '@/lib/api-error';
import { browserApi } from '@/lib/browser-api';

/** Sets the PIN typed at a counter to approve a bigger discount; the password confirms it. */
export function ApprovalPinForm() {
  const t = useTranslations();
  const router = useRouter();
  const [failure, setFailure] = useState<ErrorKey | 'pinBad' | null>(null);
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const pin = toLatinDigits(String(data.get('pin') ?? '')).trim();
    if (!/^\d{4,6}$/.test(pin)) {
      setFailure('pinBad');
      return;
    }
    setState('saving');
    setFailure(null);
    try {
      const { response, error } = await browserApi.PUT('/api/v1/me/approval-pin', {
        body: { pin, password: String(data.get('password') ?? '') },
      });
      if (response.ok) {
        form.reset();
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
    <form onSubmit={submit} onChange={() => setState('idle')} className="space-y-3" noValidate>
      {failure ? (
        <FormError>
          {failure === 'pinBad' ? t('security.pinBad') : t(`errors.${failure}`)}
        </FormError>
      ) : null}
      <div className="grid max-w-md gap-3 sm:grid-cols-2">
        <Field
          label={t('security.newPin')}
          name="pin"
          type="password"
          inputMode="numeric"
          autoComplete="off"
          maxLength={6}
          className="tracking-widest"
        />
        <PasswordField
          label={t('security.yourPassword')}
          name="password"
          autoComplete="current-password"
        />
      </div>
      <div className="flex items-center gap-3">
        <Button type="submit" variant="primary" disabled={state === 'saving'}>
          {state === 'saving' ? t('common.saving') : t('security.savePin')}
        </Button>
        {state === 'saved' ? (
          <span role="status" className="animate-fade-in text-success">
            {t('security.pinSaved')}
          </span>
        ) : null}
      </div>
    </form>
  );
}
