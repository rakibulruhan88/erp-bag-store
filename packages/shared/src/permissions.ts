/**
 * Every permission the system knows, named `module.action`. Roles are sets of
 * these. The list grows with each milestone; a permission is added here first,
 * then enforced by a guard in the API and used to hide UI in the web app.
 */
export const PERMISSIONS = {
  // M1: access
  USER_VIEW: 'user.view',
  USER_MANAGE: 'user.manage',
  ROLE_MANAGE: 'role.manage',
  AUDIT_VIEW: 'audit.view',
  // Cost price and profit are hidden from anyone without this.
  COST_VIEW: 'cost.view',
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const ALL_PERMISSIONS: readonly Permission[] = Object.values(PERMISSIONS);
