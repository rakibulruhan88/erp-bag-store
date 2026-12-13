import { describe, expect, it } from 'vitest';
import type { Grant } from './auth.js';
import { PERMISSIONS } from './permissions.js';
import {
  hasGlobalPermission,
  locationsWithPermission,
  roleNeedsMfa,
  saveRoleSchema,
} from './role-admin.js';
import { createUserSchema } from './users.js';

const STORE_1 = { id: 'store-1', code: 'S1', name: 'Store 1' };
const STORE_2 = { id: 'store-2', code: 'S2', name: 'Store 2' };
const grant = (location: Grant['location'], ...permissions: Grant['permissions']): Grant => ({
  role: { key: 'r', name: 'R' },
  location,
  permissions,
});

describe('roleNeedsMfa', () => {
  it('is true for a role that can manage users, roles or sessions', () => {
    expect(roleNeedsMfa([PERMISSIONS.USER_VIEW, PERMISSIONS.USER_MANAGE])).toBe(true);
    expect(roleNeedsMfa([PERMISSIONS.ROLE_MANAGE])).toBe(true);
    expect(roleNeedsMfa([PERMISSIONS.SESSION_MANAGE])).toBe(true);
  });

  it('is false for a role that only looks', () => {
    expect(roleNeedsMfa([PERMISSIONS.USER_VIEW, PERMISSIONS.COST_VIEW])).toBe(false);
    expect(roleNeedsMfa([])).toBe(false);
  });
});

describe('hasGlobalPermission', () => {
  it('needs a grant with no location', () => {
    expect(
      hasGlobalPermission(
        { grants: [grant(null, PERMISSIONS.AUDIT_VIEW)] },
        PERMISSIONS.AUDIT_VIEW,
      ),
    ).toBe(true);
    expect(
      hasGlobalPermission(
        { grants: [grant(STORE_1, PERMISSIONS.AUDIT_VIEW)] },
        PERMISSIONS.AUDIT_VIEW,
      ),
    ).toBe(false);
  });
});

describe('locationsWithPermission', () => {
  it('answers all for a global grant', () => {
    const user = {
      grants: [grant(STORE_1, PERMISSIONS.USER_VIEW), grant(null, PERMISSIONS.USER_VIEW)],
    };
    expect(locationsWithPermission(user, PERMISSIONS.USER_VIEW)).toBe('all');
  });

  it('lists each location once', () => {
    const user = {
      grants: [
        grant(STORE_1, PERMISSIONS.USER_VIEW),
        grant(STORE_1, PERMISSIONS.USER_VIEW, PERMISSIONS.COST_VIEW),
        grant(STORE_2, PERMISSIONS.COST_VIEW),
      ],
    };
    expect(locationsWithPermission(user, PERMISSIONS.USER_VIEW)).toEqual([STORE_1.id]);
  });

  it('is empty when the permission is held nowhere', () => {
    expect(locationsWithPermission({ grants: [] }, PERMISSIONS.USER_VIEW)).toEqual([]);
  });
});

describe('saveRoleSchema', () => {
  it('drops a permission listed twice', () => {
    const parsed = saveRoleSchema.parse({
      name: 'Shift lead',
      permissions: [PERMISSIONS.USER_VIEW, PERMISSIONS.USER_VIEW],
      requiresMfa: false,
    });
    expect(parsed.permissions).toEqual([PERMISSIONS.USER_VIEW]);
  });

  it('rejects a permission the system does not have', () => {
    expect(
      saveRoleSchema.safeParse({ name: 'Bad', permissions: ['made.up'], requiresMfa: false })
        .success,
    ).toBe(false);
  });
});

describe('createUserSchema', () => {
  const ROLE = '0193a8f0-0000-7000-8000-000000000001';
  const base = {
    fullName: 'Karim Uddin',
    locale: 'bn',
    roles: [{ roleId: ROLE, locationId: null }],
  };

  it('normalises the username', () => {
    expect(createUserSchema.parse({ ...base, username: '  Karim.S1 ' }).username).toBe('karim.s1');
  });

  it('rejects a username with spaces or symbols', () => {
    expect(createUserSchema.safeParse({ ...base, username: 'karim uddin' }).success).toBe(false);
    expect(createUserSchema.safeParse({ ...base, username: 'k@rim' }).success).toBe(false);
  });

  it('needs at least one role', () => {
    expect(createUserSchema.safeParse({ ...base, username: 'karim', roles: [] }).success).toBe(
      false,
    );
  });

  it('rejects the same role twice at one location', () => {
    const roles = [
      { roleId: ROLE, locationId: null },
      { roleId: ROLE, locationId: null },
    ];
    expect(createUserSchema.safeParse({ ...base, username: 'karim', roles }).success).toBe(false);
  });
});
