'use client';

import type { ManagedUser } from '@bag-erp/shared';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { ConfirmButton } from '@/components/ui/confirm-button';
import { FormError } from '@/components/ui/form-error';
import { errorKeyOf } from '@/lib/api-error';
import { browserApi } from '@/lib/browser-api';
import { TemporaryPasswordNotice } from './temporary-password-notice';

/**
 * The switches on someone's account: reset, unlock, sign out, deactivate.
 * Each one that takes something away asks first, in plain words.
 */
export function UserActions({ user, canSignOut }: { user: ManagedUser; canSignOut: boolean }) {
  const t = useTranslations();
  const router = useRouter();
  const [newPassword, setNewPassword] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const path = { params: { path: { id: user.id } } };
  const name = user.fullName;

  /** Runs a request and gives the dialog an error message, or nothing on success. */
  async function run(request: () => Promise<{ response: Response; error?: unknown }>) {
    setDone(false);
    setFailure(null);
    try {
      const { response, error } = await request();
      if (!response.ok) {
        return t(`errors.${errorKeyOf(error)}`);
      }
      setDone(true);
      router.refresh();
    } catch {
      return t('errors.UNEXPECTED');
    }
  }

  async function unlock() {
    setFailure((await run(() => browserApi.POST('/api/v1/users/{id}/unlock', path))) ?? null);
  }

  return (
    <div className="space-y-3">
      {failure ? <FormError>{failure}</FormError> : null}
      {newPassword ? (
        <TemporaryPasswordNotice name={name} username={user.username} password={newPassword} />
      ) : null}

      <div className="flex flex-wrap gap-2">
        <ConfirmButton
          label={t('users.resetPassword')}
          title={t('users.resetPassword')}
          description={t('users.resetPasswordConfirm', { name })}
          onConfirm={async () => {
            setNewPassword(null);
            try {
              const { data, error } = await browserApi.POST(
                '/api/v1/users/{id}/reset-password',
                path,
              );
              if (!data) {
                return t(`errors.${errorKeyOf(error)}`);
              }
              setNewPassword(data.temporaryPassword);
              router.refresh();
            } catch {
              return t('errors.UNEXPECTED');
            }
          }}
        />

        {user.mfaEnrolled ? (
          <ConfirmButton
            label={t('users.resetMfa')}
            title={t('users.resetMfa')}
            description={t('users.resetMfaConfirm', { name })}
            onConfirm={() => run(() => browserApi.POST('/api/v1/users/{id}/reset-mfa', path))}
          />
        ) : null}

        {user.lockedUntil ? <Button onClick={unlock}>{t('users.unlock')}</Button> : null}

        {canSignOut && user.isActive ? (
          <ConfirmButton
            label={t('users.signOutEverywhere')}
            title={t('users.signOutEverywhere')}
            description={t('users.signOutEverywhereConfirm', { name })}
            onConfirm={() => run(() => browserApi.POST('/api/v1/users/{id}/revoke-sessions', path))}
          />
        ) : null}

        {user.isActive ? (
          <ConfirmButton
            danger
            label={t('users.deactivate')}
            title={t('users.deactivate')}
            description={t('users.deactivateConfirm', { name })}
            onConfirm={() => run(() => browserApi.POST('/api/v1/users/{id}/deactivate', path))}
          />
        ) : (
          <Button
            variant="primary"
            onClick={async () =>
              setFailure(
                (await run(() => browserApi.POST('/api/v1/users/{id}/activate', path))) ?? null,
              )
            }
          >
            {t('users.activate')}
          </Button>
        )}
      </div>

      {done ? (
        <p role="status" className="animate-fade-in text-success">
          {t('users.done')}
        </p>
      ) : null}
    </div>
  );
}
