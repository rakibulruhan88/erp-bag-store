'use client';

import type { MfaEnrollment } from '@bag-erp/shared';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { FormError } from '@/components/ui/form-error';
import { QrCode } from '@/components/ui/qr-code';
import { browserApi } from '@/lib/browser-api';
import { RecoveryCodeList } from './recovery-codes';

type Failure = 'codeInvalid' | 'tooManyAttempts' | 'unexpected';

/**
 * Sets up an authenticator app in three steps: explain, scan and confirm,
 * then save the recovery codes. `replace` moves an existing setup to a new
 * phone; the old one keeps working until the new one is confirmed.
 */
export function TwoFactorSetup({
  required,
  replace,
  userId,
}: {
  required: boolean;
  replace: boolean;
  userId: string;
}) {
  const t = useTranslations('twoFactor');
  const tAuth = useTranslations('auth');
  const router = useRouter();

  const [enrollment, setEnrollment] = useState<MfaEnrollment | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);

  async function start() {
    setPending(true);
    setFailure(null);
    try {
      const { data } = await browserApi.POST(
        replace ? '/api/v1/auth/mfa/replace' : '/api/v1/auth/mfa/enroll',
      );
      if (data) {
        setEnrollment(data);
      } else {
        setFailure('unexpected');
      }
    } catch {
      setFailure('unexpected');
    }
    setPending(false);
  }

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = String(new FormData(event.currentTarget).get('code') ?? '');
    setPending(true);
    setFailure(null);
    try {
      const { data, response } = await browserApi.POST('/api/v1/auth/mfa/confirm', {
        body: { code },
      });
      if (data) {
        setRecoveryCodes(data.recoveryCodes);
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

  function finish() {
    router.replace(replace ? '/account/security' : '/');
    router.refresh();
  }

  /** Two-step sign-in is optional: go on without it, and stop asking until the browser closes. */
  function skip() {
    document.cookie = `mfa-skip=${userId}; path=/; samesite=lax`;
    router.replace('/');
    router.refresh();
  }

  const skipButton = replace ? null : (
    <Button variant="ghost" size="lg" className="w-full" disabled={pending} onClick={skip}>
      {t('skip')}
    </Button>
  );

  if (recoveryCodes) {
    return (
      <div className="space-y-3.5">
        <div>
          <h2 className="font-semibold">{t('codesTitle')}</h2>
          <p className="mt-0.5 text-muted-foreground">{t('codesBody')}</p>
        </div>
        <RecoveryCodeList codes={recoveryCodes} />
        <label className="flex items-start gap-2">
          <input
            type="checkbox"
            className="mt-1 size-4 accent-(--accent)"
            checked={saved}
            onChange={(event) => setSaved(event.target.checked)}
          />
          <span>{t('saved')}</span>
        </label>
        <Button variant="primary" size="lg" className="w-full" disabled={!saved} onClick={finish}>
          {t('finish')}
        </Button>
      </div>
    );
  }

  if (enrollment) {
    return (
      <form onSubmit={confirm} className="space-y-3.5" noValidate>
        <div>
          <h2 className="font-semibold">{t('scanTitle')}</h2>
          <p className="mt-0.5 text-muted-foreground">{t('scanBody')}</p>
        </div>
        <div className="flex justify-center rounded-md bg-surface-muted p-4">
          <QrCode value={enrollment.uri} label={t('scanTitle')} />
        </div>
        <div>
          <p className="text-xs text-muted-foreground">{t('manualKey')}</p>
          <p lang="en" className="mt-1 font-mono text-control break-all select-all">
            {enrollment.secret.replace(/(.{4})/g, '$1 ').trim()}
          </p>
        </div>
        {failure ? <FormError>{tAuth(failure)}</FormError> : null}
        <Field
          label={t('enterCode')}
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={7}
          autoFocus
          required
        />
        <Button type="submit" variant="primary" size="lg" className="w-full" disabled={pending}>
          {pending ? t('confirming') : t('confirm')}
        </Button>
        {skipButton}
      </form>
    );
  }

  return (
    <div className="space-y-3.5">
      <p>{replace ? t('replaceIntro') : required ? t('requiredIntro') : t('optionalIntro')}</p>
      <p className="text-muted-foreground">{t('appHint')}</p>
      {failure ? <FormError>{tAuth(failure)}</FormError> : null}
      <div className="space-y-2">
        <Button variant="primary" size="lg" className="w-full" disabled={pending} onClick={start}>
          {pending ? t('starting') : t('start')}
        </Button>
        {skipButton}
      </div>
    </div>
  );
}
