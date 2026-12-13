'use client';

import { PASSWORD_MIN_LENGTH, passwordProblems, type PasswordProblem } from '@bag-erp/shared';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { PasswordField } from '@/components/ui/password-field';
import { FormError } from '@/components/ui/form-error';
import { browserApi } from '@/lib/browser-api';

const PROBLEM_MESSAGE = {
  TOO_SHORT: 'passwordTooShort',
  TOO_LONG: 'passwordTooLong',
  CONTAINS_USERNAME: 'passwordContainsUsername',
  TOO_COMMON: 'passwordTooCommon',
} as const satisfies Record<PasswordProblem, string>;

const REASON_MESSAGE = {
  CURRENT_PASSWORD_WRONG: 'currentPasswordWrong',
  PASSWORD_UNCHANGED: 'passwordUnchanged',
  PASSWORD_TOO_SHORT: 'passwordTooShort',
  PASSWORD_TOO_LONG: 'passwordTooLong',
  PASSWORD_CONTAINS_USERNAME: 'passwordContainsUsername',
  PASSWORD_TOO_COMMON: 'passwordTooCommon',
} as const;

type MessageKey =
  | (typeof REASON_MESSAGE)[keyof typeof REASON_MESSAGE]
  | 'passwordMismatch'
  | 'tooManyAttempts'
  | 'unexpected';

export function ChangePasswordForm({ username }: { username: string }) {
  const t = useTranslations('auth');
  const router = useRouter();
  const [failure, setFailure] = useState<MessageKey | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const currentPassword = String(form.get('currentPassword') ?? '');
    const newPassword = String(form.get('newPassword') ?? '');

    // The same rules the API enforces, checked first for a faster answer.
    const [problem] = passwordProblems(newPassword, username);
    if (problem) {
      setFailure(PROBLEM_MESSAGE[problem]);
      return;
    }
    if (newPassword !== String(form.get('confirmPassword') ?? '')) {
      setFailure('passwordMismatch');
      return;
    }

    setPending(true);
    setFailure(null);
    try {
      const { error, response } = await browserApi.POST('/api/v1/auth/password', {
        body: { currentPassword, newPassword },
      });
      if (response.ok) {
        router.replace('/');
        router.refresh();
        return;
      }
      const reason = (error as { reason?: string } | undefined)?.reason;
      setFailure(
        response.status === 429
          ? 'tooManyAttempts'
          : reason && reason in REASON_MESSAGE
            ? REASON_MESSAGE[reason as keyof typeof REASON_MESSAGE]
            : 'unexpected',
      );
    } catch {
      setFailure('unexpected');
    }
    setPending(false);
  }

  return (
    <form onSubmit={submit} className="space-y-3.5" noValidate>
      {failure ? <FormError>{t(failure, { min: PASSWORD_MIN_LENGTH })}</FormError> : null}
      {/* Lets a password manager file the new password under the right account. */}
      <input type="text" name="username" value={username} autoComplete="username" readOnly hidden />
      <PasswordField
        label={t('currentPassword')}
        name="currentPassword"
        autoComplete="current-password"
        autoFocus
        required
      />
      <PasswordField
        label={t('newPassword')}
        name="newPassword"
        autoComplete="new-password"
        hint={t('passwordHint', { min: PASSWORD_MIN_LENGTH })}
        required
      />
      <PasswordField
        label={t('confirmPassword')}
        name="confirmPassword"
        autoComplete="new-password"
        required
      />
      <Button type="submit" variant="primary" size="lg" className="w-full" disabled={pending}>
        {pending ? t('saving') : t('savePassword')}
      </Button>
    </form>
  );
}
