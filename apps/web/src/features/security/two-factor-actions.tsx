'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { FormError } from '@/components/ui/form-error';
import { Input } from '@/components/ui/input';
import { RecoveryCodeList } from '@/features/auth/recovery-codes';
import { browserApi } from '@/lib/browser-api';

type Action = 'newCodes' | 'turnOff';
type Failure = 'codeInvalid' | 'tooManyAttempts' | 'unexpected';

const LINK_BUTTON =
  'inline-flex h-11 items-center justify-center md:h-9 rounded-md bg-surface px-3 text-control font-medium shadow-button transition-colors duration-150 ease-standard hover:bg-surface-hover';

/**
 * What a user can do with their two-step sign-in. Making new recovery codes
 * and turning it off both ask for a fresh code: an unattended, signed-in
 * computer must not be enough for either.
 */
export function TwoFactorActions({ enrolled }: { enrolled: boolean }) {
  const t = useTranslations('security');
  const tAuth = useTranslations('auth');
  const router = useRouter();
  const [action, setAction] = useState<Action | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [pending, setPending] = useState(false);
  const [newCodes, setNewCodes] = useState<string[] | null>(null);

  if (!enrolled) {
    return (
      <Link href="/two-factor" className={LINK_BUTTON}>
        {t('turnOn')}
      </Link>
    );
  }

  function close() {
    setAction(null);
    setFailure(null);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = String(new FormData(event.currentTarget).get('code') ?? '');
    setPending(true);
    setFailure(null);
    try {
      const { data, response } =
        action === 'newCodes'
          ? await browserApi.POST('/api/v1/auth/mfa/recovery-codes', { body: { code } })
          : await browserApi.POST('/api/v1/auth/mfa/disable', { body: { code } });

      if (response.ok) {
        if (action === 'newCodes' && data) {
          setNewCodes(data.recoveryCodes);
        }
        close();
        router.refresh();
      } else {
        setFailure(
          response.status === 429
            ? 'tooManyAttempts'
            : response.status === 401 || response.status === 400
              ? 'codeInvalid'
              : 'unexpected',
        );
      }
    } catch {
      setFailure('unexpected');
    }
    setPending(false);
  }

  if (newCodes) {
    return (
      <div className="w-full animate-fade-in space-y-3">
        <p>{t('newCodesReady')}</p>
        <RecoveryCodeList codes={newCodes} />
        <Button onClick={() => setNewCodes(null)}>{t('done')}</Button>
      </div>
    );
  }

  if (action) {
    return (
      <form onSubmit={submit} className="w-full animate-fade-in space-y-2.5" noValidate>
        {failure ? <FormError>{tAuth(failure)}</FormError> : null}
        <label className="block">
          <span className="mb-1 block">{t('codePrompt')}</span>
          <Input
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={7}
            className="max-w-40"
            autoFocus
            required
          />
        </label>
        <div className="flex gap-2">
          <Button type="submit" variant="primary" disabled={pending}>
            {pending ? t('working') : t('confirm')}
          </Button>
          <Button onClick={close} disabled={pending}>
            {t('cancel')}
          </Button>
        </div>
      </form>
    );
  }

  return (
    <div className="flex flex-wrap gap-2">
      <Button onClick={() => setAction('newCodes')}>{t('newCodes')}</Button>
      <Link href="/two-factor?replace" className={LINK_BUTTON}>
        {t('newPhone')}
      </Link>
      <Button onClick={() => setAction('turnOff')}>{t('turnOff')}</Button>
    </div>
  );
}
