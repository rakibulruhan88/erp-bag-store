'use client';

import type { AuthUser } from '@bag-erp/shared';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { FormError } from '@/components/ui/form-error';
import { PasswordField } from '@/components/ui/password-field';
import { setLocale } from '@/i18n/actions';
import { browserApi } from '@/lib/browser-api';

type Failure = 'invalidCredentials' | 'codeInvalid' | 'tooManyAttempts' | 'unexpected';

function failureOf(status: number, whenRefused: Failure): Failure {
  if (status === 401 || status === 400) {
    return whenRefused;
  }
  return status === 429 ? 'tooManyAttempts' : 'unexpected';
}

/**
 * Sign-in in one or two steps: the password, then, for accounts with an
 * authenticator app, a code from it (or a recovery code).
 */
export function SignInForm() {
  const t = useTranslations('auth');
  const router = useRouter();
  const [step, setStep] = useState<'password' | 'code'>('password');
  const [useRecovery, setUseRecovery] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [pending, setPending] = useState(false);

  async function enter(user: AuthUser) {
    const next = user.mustChangePassword
      ? '/change-password'
      : user.mfa.required && !user.mfa.enrolled
        ? '/two-factor'
        : '/';
    try {
      // The language is the user's own setting: it follows them to any computer.
      await setLocale(user.locale);
    } catch {
      // This page came from the version before an update, so the server no
      // longer knows its actions. The sign-in itself worked: load the next
      // page fresh from the new version.
      window.location.assign(next);
      return;
    }
    router.replace(next);
    router.refresh();
  }

  async function submitPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setFailure(null);
    try {
      const { data, response } = await browserApi.POST('/api/v1/auth/sign-in', {
        body: {
          username: String(form.get('username') ?? ''),
          password: String(form.get('password') ?? ''),
        },
      });
      if (data?.status === 'signed_in') {
        await enter(data.user);
        return;
      }
      if (data?.status === 'mfa_required') {
        setStep('code');
      } else {
        setFailure(failureOf(response.status, 'invalidCredentials'));
      }
    } catch {
      setFailure('unexpected');
    }
    setPending(false);
  }

  async function submitCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = String(new FormData(event.currentTarget).get('code') ?? '').trim();
    setPending(true);
    setFailure(null);
    try {
      const { data, response } = await browserApi.POST('/api/v1/auth/mfa/verify', {
        body: useRecovery ? { recoveryCode: value } : { code: value },
      });
      if (data?.status === 'signed_in') {
        await enter(data.user);
        return;
      }
      setFailure(failureOf(response.status, 'codeInvalid'));
    } catch {
      setFailure('unexpected');
    }
    setPending(false);
  }

  if (step === 'code') {
    return (
      <form onSubmit={submitCode} className="space-y-4" noValidate>
        <div className="mb-6">
          <h1 className="text-xl font-semibold tracking-tight">{t('codeTitle')}</h1>
          <p className="mt-1 text-muted-foreground">{t('codeSubtitle')}</p>
        </div>
        {failure ? <FormError>{t(failure)}</FormError> : null}
        {/* The key remounts the field when switching, so it starts empty. */}
        <Field
          key={useRecovery ? 'recovery' : 'code'}
          label={useRecovery ? t('recoveryCode') : t('code')}
          name="code"
          inputMode={useRecovery ? 'text' : 'numeric'}
          autoComplete="one-time-code"
          autoCapitalize="none"
          spellCheck={false}
          className="h-10 text-sm tracking-widest"
          autoFocus
          required
        />
        <Button
          type="submit"
          variant="primary"
          size="lg"
          className="mt-2 h-10 w-full text-sm"
          disabled={pending}
        >
          {pending ? t('verifying') : t('verify')}
        </Button>
        <div className="flex flex-col items-start gap-1.5 text-control">
          <button
            type="button"
            className="rounded-sm text-link transition-colors duration-150 hover:underline"
            onClick={() => {
              setUseRecovery((value) => !value);
              setFailure(null);
            }}
          >
            {useRecovery ? t('useAppCode') : t('useRecoveryCode')}
          </button>
          <button
            type="button"
            className="rounded-sm text-muted-foreground transition-colors duration-150 hover:text-foreground"
            onClick={() => {
              setStep('password');
              setUseRecovery(false);
              setFailure(null);
            }}
          >
            {t('startOver')}
          </button>
        </div>
      </form>
    );
  }

  return (
    <form onSubmit={submitPassword} className="space-y-4" noValidate>
      <div className="mb-6">
        <h1 className="text-xl font-semibold tracking-tight">{t('signInTitle')}</h1>
        <p className="mt-1 text-muted-foreground">{t('signInSubtitle')}</p>
      </div>
      {failure ? <FormError>{t(failure)}</FormError> : null}
      <Field
        label={t('username')}
        name="username"
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        className="h-10 text-sm"
        autoFocus
        required
      />
      <PasswordField
        label={t('password')}
        name="password"
        autoComplete="current-password"
        className="h-10 text-sm"
        required
      />
      <Button
        type="submit"
        variant="primary"
        size="lg"
        className="mt-2 h-10 w-full text-sm"
        disabled={pending}
      >
        {pending ? t('signingIn') : t('signIn')}
      </Button>
      <p className="border-t border-border pt-4 text-center text-xs text-muted-foreground">
        {t('forgotPassword')}
      </p>
    </form>
  );
}
