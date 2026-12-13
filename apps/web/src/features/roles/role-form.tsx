'use client';

import { ALL_PERMISSIONS, roleNeedsMfa, type ManagedRole, type Permission } from '@bag-erp/shared';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { ButtonLink } from '@/components/ui/button-link';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { ConfirmButton } from '@/components/ui/confirm-button';
import { Field } from '@/components/ui/field';
import { FormError } from '@/components/ui/form-error';
import { errorKeyOf, type ErrorKey } from '@/lib/api-error';
import { browserApi } from '@/lib/browser-api';
import {
  permissionDescription,
  permissionGroupLabel,
  permissionLabel,
  roleLabel,
} from '@/lib/labels';

/** Permissions grouped by the part of the software they belong to: `user.view` → `user`. */
const GROUPS = [
  ...new Set(ALL_PERMISSIONS.map((permission) => permission.split('.')[0] ?? '')),
].map((group) => ({
  group,
  permissions: ALL_PERMISSIONS.filter((permission) => permission.startsWith(`${group}.`)),
}));

/**
 * Creates or edits a custom role. With `readOnly` it only shows what a role
 * allows, which is how built-in roles are presented.
 */
export function RoleForm({ role, readOnly = false }: { role?: ManagedRole; readOnly?: boolean }) {
  const t = useTranslations();
  const router = useRouter();
  const [selected, setSelected] = useState<Set<Permission>>(() => new Set(role?.permissions));
  const [requiresMfa, setRequiresMfa] = useState(role?.requiresMfa ?? false);
  const [failure, setFailure] = useState<ErrorKey | null>(null);
  const [pending, setPending] = useState(false);

  // The API forces this too; the checkbox only shows what will happen.
  const mfaForced = roleNeedsMfa([...selected]);

  function toggle(permission: Permission, on: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      if (on) {
        next.add(permission);
      } else {
        next.delete(permission);
      }
      return next;
    });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = {
      name: String(new FormData(event.currentTarget).get('name') ?? ''),
      permissions: [...selected],
      requiresMfa: requiresMfa || mfaForced,
    };
    setPending(true);
    setFailure(null);
    try {
      const { data, error } = role
        ? await browserApi.PUT('/api/v1/roles/{id}', { params: { path: { id: role.id } }, body })
        : await browserApi.POST('/api/v1/roles', { body });
      if (data) {
        router.push('/roles');
        router.refresh();
        return;
      }
      setFailure(errorKeyOf(error));
    } catch {
      setFailure('UNEXPECTED');
    }
    setPending(false);
  }

  async function remove() {
    if (!role) {
      return;
    }
    try {
      const { response, error } = await browserApi.DELETE('/api/v1/roles/{id}', {
        params: { path: { id: role.id } },
      });
      if (!response.ok) {
        return t(`errors.${errorKeyOf(error)}`);
      }
      router.push('/roles');
      router.refresh();
    } catch {
      return t('errors.UNEXPECTED');
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      {failure ? <FormError>{t(`errors.${failure}`)}</FormError> : null}

      <Card className="space-y-3.5 p-4">
        {readOnly ? <p className="text-muted-foreground">{t('roles.builtInNote')}</p> : null}
        <div className="max-w-sm">
          <Field
            label={t('roles.roleName')}
            name="name"
            defaultValue={role ? (readOnly ? roleLabel(t, role) : role.name) : ''}
            maxLength={100}
            disabled={readOnly}
            required
          />
        </div>
        <Checkbox
          label={t('roles.requiresMfa')}
          description={mfaForced ? t('roles.requiresMfaForced') : undefined}
          checked={requiresMfa || mfaForced}
          disabled={readOnly || mfaForced}
          onChange={(event) => setRequiresMfa(event.target.checked)}
        />
      </Card>

      <Card className="p-4">
        <h2 className="text-sm font-semibold">{t('roles.permissions')}</h2>
        <div className="mt-3 grid gap-x-8 gap-y-5 sm:grid-cols-2">
          {GROUPS.map(({ group, permissions }) => (
            <fieldset key={group} className="space-y-2.5">
              <legend className="mb-2 text-xs font-medium text-muted-foreground">
                {permissionGroupLabel(t, group)}
              </legend>
              {permissions.map((permission) => (
                <Checkbox
                  key={permission}
                  label={permissionLabel(t, permission)}
                  description={permissionDescription(t, permission)}
                  checked={selected.has(permission)}
                  disabled={readOnly}
                  onChange={(event) => toggle(permission, event.target.checked)}
                />
              ))}
            </fieldset>
          ))}
        </div>
      </Card>

      {readOnly ? (
        <ButtonLink href="/roles">{t('common.back')}</ButtonLink>
      ) : (
        <div className="space-y-2">
          {role ? <p className="text-muted-foreground">{t('roles.changeNote')}</p> : null}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-2">
              <Button type="submit" variant="primary" disabled={pending}>
                {pending ? t('common.saving') : role ? t('common.save') : t('roles.create')}
              </Button>
              <ButtonLink href="/roles">{t('common.cancel')}</ButtonLink>
            </div>
            {role ? (
              <ConfirmButton
                danger
                label={t('roles.delete')}
                title={t('roles.delete')}
                description={t('roles.deleteConfirm', { name: role.name })}
                onConfirm={remove}
              />
            ) : null}
          </div>
        </div>
      )}
    </form>
  );
}
