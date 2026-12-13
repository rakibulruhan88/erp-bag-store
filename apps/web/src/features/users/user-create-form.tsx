'use client';

import {
  toLatinDigits,
  DEFAULT_LOCALE,
  LOCALES,
  type LocationInfo,
  type ManagedRole,
  type TemporaryPassword,
} from '@bag-erp/shared';
import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { ButtonLink } from '@/components/ui/button-link';
import { Card } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { FormError } from '@/components/ui/form-error';
import { Select } from '@/components/ui/select';
import { LOCALE_NAMES } from '@/i18n/config';
import { errorKeyOf, type ErrorKey } from '@/lib/api-error';
import { browserApi } from '@/lib/browser-api';
import {
  RoleAssignmentsEditor,
  toAssignments,
  type AssignmentRow,
} from './role-assignments-editor';
import { TemporaryPasswordNotice } from './temporary-password-notice';

export function UserCreateForm({
  roles,
  locations,
}: {
  roles: ManagedRole[];
  locations: LocationInfo[];
}) {
  const t = useTranslations();
  const [rows, setRows] = useState<AssignmentRow[]>([{ key: 'first', roleId: '', locationId: '' }]);
  const [failure, setFailure] = useState<ErrorKey | null>(null);
  const [pending, setPending] = useState(false);
  const [created, setCreated] = useState<TemporaryPassword | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    // "01711-123456", "+880 1711 123456" and Bangla digits all work.
    const phone = toLatinDigits(String(form.get('phone') ?? '')).replace(/[\s\-().]/g, '');
    const assignments = toAssignments(rows);
    if (String(form.get('fullName') ?? '').trim().length < 2) {
      setFailure('USER_NAME_MISSING');
      return;
    }
    if (assignments.length === 0) {
      setFailure('USER_ROLE_MISSING');
      return;
    }
    if (phone && !/^\+?[0-9]{6,15}$/.test(phone)) {
      setFailure('USER_PHONE_BAD');
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      const { data, error } = await browserApi.POST('/api/v1/users', {
        body: {
          username: String(form.get('username') ?? ''),
          fullName: String(form.get('fullName') ?? ''),
          phone: phone || null,
          locale: form.get('locale') === 'bn' ? 'bn' : 'en',
          roles: assignments,
        },
      });
      if (data) {
        setCreated(data);
      } else {
        setFailure(errorKeyOf(error));
      }
    } catch {
      setFailure('UNEXPECTED');
    }
    setPending(false);
  }

  if (created) {
    return (
      <Card className="space-y-3 p-4">
        <h2 className="text-sm font-semibold">
          {t('users.createdTitle', { name: created.user.fullName })}
        </h2>
        <TemporaryPasswordNotice
          name={created.user.fullName}
          username={created.user.username}
          password={created.temporaryPassword}
        />
        <div className="flex flex-wrap gap-2">
          <ButtonLink href={`/users/${created.user.id}`} variant="primary">
            {t('common.open')}
          </ButtonLink>
          <ButtonLink href="/users">{t('users.backToList')}</ButtonLink>
        </div>
      </Card>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      {failure ? <FormError>{t(`errors.${failure}`)}</FormError> : null}

      <Card className="space-y-3.5 p-4">
        <h2 className="text-sm font-semibold">{t('users.profileTitle')}</h2>
        <div className="grid gap-3.5 sm:grid-cols-2">
          <Field
            label={t('users.username')}
            name="username"
            hint={t('users.usernameHint')}
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            maxLength={32}
            required
          />
          <Field
            label={t('users.fullName')}
            name="fullName"
            autoComplete="off"
            maxLength={100}
            required
          />
          <Field
            label={t('users.phone')}
            name="phone"
            inputMode="tel"
            autoComplete="off"
            maxLength={16}
          />
          <label className="block space-y-1">
            <span className="block">{t('users.language')}</span>
            <Select name="locale" defaultValue={DEFAULT_LOCALE}>
              {LOCALES.map((locale) => (
                <option key={locale} value={locale}>
                  {LOCALE_NAMES[locale]}
                </option>
              ))}
            </Select>
          </label>
        </div>
      </Card>

      <Card className="space-y-3 p-4">
        <div>
          <h2 className="text-sm font-semibold">{t('users.rolesTitle')}</h2>
          <p className="mt-0.5 text-muted-foreground">{t('users.rolesHelp')}</p>
        </div>
        <RoleAssignmentsEditor rows={rows} onChange={setRows} roles={roles} locations={locations} />
      </Card>

      <div className="flex gap-2">
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? t('users.creating') : t('users.create')}
        </Button>
        <ButtonLink href="/users">{t('common.cancel')}</ButtonLink>
      </div>
    </form>
  );
}
