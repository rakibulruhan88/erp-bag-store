'use client';

import type { LocationInfo, ManagedRole, ManagedUser } from '@bag-erp/shared';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { FormError } from '@/components/ui/form-error';
import { errorKeyOf, type ErrorKey } from '@/lib/api-error';
import { browserApi } from '@/lib/browser-api';
import {
  RoleAssignmentsEditor,
  toAssignments,
  toRows,
  type AssignmentRow,
} from './role-assignments-editor';

export function UserRolesForm({
  user,
  roles,
  locations,
}: {
  user: ManagedUser;
  roles: ManagedRole[];
  locations: LocationInfo[];
}) {
  const t = useTranslations();
  const router = useRouter();
  const [rows, setRows] = useState<AssignmentRow[]>(() =>
    toRows(
      user.roles.map(({ role, location }) => ({
        roleId: role.id,
        locationId: location?.id ?? null,
      })),
    ),
  );
  const [failure, setFailure] = useState<ErrorKey | null>(null);
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle');

  async function save() {
    setState('saving');
    setFailure(null);
    try {
      const { data, error } = await browserApi.PUT('/api/v1/users/{id}/roles', {
        params: { path: { id: user.id } },
        body: { roles: toAssignments(rows) },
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
    <div className="space-y-3">
      {failure ? <FormError>{t(`errors.${failure}`)}</FormError> : null}
      <RoleAssignmentsEditor
        rows={rows}
        onChange={(next) => {
          setRows(next);
          setState('idle');
        }}
        roles={roles}
        locations={locations}
      />
      <div className="flex items-center gap-3">
        <Button variant="primary" disabled={state === 'saving'} onClick={save}>
          {state === 'saving' ? t('common.saving') : t('users.saveRoles')}
        </Button>
        {state === 'saved' ? (
          <span role="status" className="animate-fade-in text-success">
            {t('common.saved')}
          </span>
        ) : null}
      </div>
    </div>
  );
}
