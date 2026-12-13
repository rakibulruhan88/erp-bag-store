import { describe, expect, it } from 'vitest';
import {
  hasPermission,
  normalizeUsername,
  passwordProblems,
  permissionsOf,
  type Grant,
} from './auth.js';
import { PERMISSIONS } from './permissions.js';

const STORE_1 = { id: 'store-1', code: 'S1', name: 'Store 1' };
const STORE_2 = { id: 'store-2', code: 'S2', name: 'Store 2' };

function grant(location: Grant['location'], ...permissions: Grant['permissions']): Grant {
  return { role: { key: 'r', name: 'R' }, location, permissions };
}

describe('hasPermission', () => {
  const manager = { grants: [grant(STORE_1, PERMISSIONS.USER_VIEW)] };

  it('allows the permission at the location of the grant', () => {
    expect(hasPermission(manager, PERMISSIONS.USER_VIEW, STORE_1.id)).toBe(true);
  });

  it('refuses the permission at another location', () => {
    expect(hasPermission(manager, PERMISSIONS.USER_VIEW, STORE_2.id)).toBe(false);
  });

  it('refuses a permission the role does not have', () => {
    expect(hasPermission(manager, PERMISSIONS.USER_MANAGE, STORE_1.id)).toBe(false);
  });

  it('treats a grant with no location as valid everywhere', () => {
    const owner = { grants: [grant(null, PERMISSIONS.USER_MANAGE)] };
    expect(hasPermission(owner, PERMISSIONS.USER_MANAGE, STORE_2.id)).toBe(true);
  });

  it('answers "anywhere at all" when no location is asked about', () => {
    expect(hasPermission(manager, PERMISSIONS.USER_VIEW)).toBe(true);
    expect(hasPermission(manager, PERMISSIONS.AUDIT_VIEW)).toBe(false);
  });

  it('refuses everything to a user with no role', () => {
    expect(hasPermission({ grants: [] }, PERMISSIONS.USER_VIEW)).toBe(false);
  });
});

describe('permissionsOf', () => {
  it('lists each permission once across grants', () => {
    const user = {
      grants: [
        grant(STORE_1, PERMISSIONS.USER_VIEW),
        grant(STORE_2, PERMISSIONS.USER_VIEW, PERMISSIONS.COST_VIEW),
      ],
    };
    expect(permissionsOf(user).sort()).toEqual([PERMISSIONS.COST_VIEW, PERMISSIONS.USER_VIEW]);
  });
});

describe('passwordProblems', () => {
  it('accepts a long passphrase', () => {
    expect(passwordProblems('nodi-pahar-akash-42', 'karim')).toEqual([]);
  });

  it('rejects a short password', () => {
    expect(passwordProblems('short1', 'karim')).toContain('TOO_SHORT');
  });

  it('rejects a password built on the username, whatever the case', () => {
    expect(passwordProblems('KARIM-2026-secret', 'karim')).toContain('CONTAINS_USERNAME');
  });

  it('rejects a password attackers try first', () => {
    expect(passwordProblems('Password123')).toContain('TOO_COMMON');
  });
});

describe('normalizeUsername', () => {
  it('trims and lowercases', () => {
    expect(normalizeUsername('  Karim.S1 ')).toBe('karim.s1');
  });
});
