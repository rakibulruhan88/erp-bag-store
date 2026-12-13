/**
 * A translator from `useTranslations()` or `getTranslations()` with no
 * namespace. Typed loosely on purpose: the keys looked up here are built from
 * data (a role key, an audit action), so they cannot be checked at compile time.
 */
interface Translator {
  (key: never): string;
  has(key: never): boolean;
}

function lookup(t: Translator, key: string, fallback: string): string {
  return t.has(key as never) ? t(key as never) : fallback;
}

/** Built-in roles are translated; a custom role shows the name it was given. */
export function roleLabel(t: Translator, role: { key: string; name: string }): string {
  return lookup(t, `roleNames.${role.key}`, role.name);
}

export function permissionLabel(t: Translator, permission: string): string {
  return lookup(t, `permissions.${permission.replace('.', '_')}.label`, permission);
}

export function permissionDescription(t: Translator, permission: string): string {
  return lookup(t, `permissions.${permission.replace('.', '_')}.description`, '');
}

export function permissionGroupLabel(t: Translator, group: string): string {
  return lookup(t, `permissionGroups.${group}`, group);
}

/** An event the web app has no words for yet still shows, by its raw name. */
export function auditActionLabel(t: Translator, action: string): string {
  return lookup(t, `auditActions.${action.replace('.', '_')}`, action);
}
