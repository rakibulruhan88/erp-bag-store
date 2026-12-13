'use client';

import type { LocationInfo, ManagedRole, RoleAssignment } from '@bag-erp/shared';
import { Plus, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { roleLabel } from '@/lib/labels';

export interface AssignmentRow {
  /** Stable while the row exists, so React keeps each row's selects apart. */
  key: string;
  roleId: string;
  /** `''` means every location. */
  locationId: string;
}

export function toRows(assignments: RoleAssignment[]): AssignmentRow[] {
  return assignments.map((assignment) => ({
    key: crypto.randomUUID(),
    roleId: assignment.roleId,
    locationId: assignment.locationId ?? '',
  }));
}

export function toAssignments(rows: AssignmentRow[]): RoleAssignment[] {
  return rows
    .filter((row) => row.roleId)
    .map((row) => ({ roleId: row.roleId, locationId: row.locationId || null }));
}

/** Rows of "this role, at this location". The API decides what the editor may actually give. */
export function RoleAssignmentsEditor({
  rows,
  onChange,
  roles,
  locations,
}: {
  rows: AssignmentRow[];
  onChange: (rows: AssignmentRow[]) => void;
  roles: ManagedRole[];
  locations: LocationInfo[];
}) {
  const t = useTranslations();

  const patch = (key: string, change: Partial<AssignmentRow>) =>
    onChange(rows.map((row) => (row.key === key ? { ...row, ...change } : row)));

  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">{t('users.roleWhereNote')}</p>
      {rows.map((row, index) => (
        <div key={row.key} className="flex flex-wrap items-center gap-2">
          <Select
            className="min-w-44 flex-1"
            aria-label={`${t('users.role')} ${index + 1}`}
            value={row.roleId}
            onChange={(event) => patch(row.key, { roleId: event.target.value })}
          >
            <option value="" disabled>
              {t('users.role')}
            </option>
            {roles.map((role) => (
              <option key={role.id} value={role.id}>
                {roleLabel(t, role)}
              </option>
            ))}
          </Select>
          <Select
            className="min-w-40 flex-1"
            aria-label={`${t('users.location')} ${index + 1}`}
            value={row.locationId}
            onChange={(event) => patch(row.key, { locationId: event.target.value })}
          >
            <option value="">{t('users.allLocations')}</option>
            {locations.map((location) => (
              <option key={location.id} value={location.id}>
                {location.name}
              </option>
            ))}
          </Select>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('common.remove')}
            disabled={rows.length === 1}
            onClick={() => onChange(rows.filter((other) => other.key !== row.key))}
          >
            <X aria-hidden />
          </Button>
        </div>
      ))}
      <Button
        size="sm"
        onClick={() =>
          onChange([...rows, { key: crypto.randomUUID(), roleId: '', locationId: '' }])
        }
      >
        <Plus aria-hidden />
        {t('users.addRole')}
      </Button>
    </div>
  );
}
