import { hasPermission, PERMISSIONS } from '@bag-erp/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { ButtonLink } from '@/components/ui/button-link';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { UserActions } from '@/features/users/user-actions';
import { UserProfileForm } from '@/features/users/user-profile-form';
import { UserRolesForm } from '@/features/users/user-roles-form';
import { UserStatus } from '@/features/users/user-status';
import { serverApi } from '@/lib/api';
import { roleLabel } from '@/lib/labels';
import { requireUser } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('users');
  return { title: t('title') };
}

export default async function UserPage({ params }: { params: Promise<{ id: string }> }) {
  const [t, me, api, { id }] = await Promise.all([
    getTranslations(),
    requireUser(),
    serverApi(),
    params,
  ]);
  if (!hasPermission(me, PERMISSIONS.USER_VIEW)) {
    return <AccessDenied />;
  }

  const [found, roles, locations] = await Promise.all([
    api.GET('/api/v1/users/{id}', { params: { path: { id } } }),
    api.GET('/api/v1/roles'),
    api.GET('/api/v1/locations'),
  ]);
  const user = found.data;
  if (!user) {
    notFound();
  }

  // What the screen offers. The API decides again, with the full rules.
  const canManage = hasPermission(me, PERMISSIONS.USER_MANAGE);
  const isSelf = user.id === me.id;

  return (
    <>
      <PageHeader
        title={user.fullName}
        subtitle={user.username}
        actions={<ButtonLink href="/users">{t('users.backToList')}</ButtonLink>}
      />

      <div className="space-y-4">
        <Card className="space-y-3.5 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">{t('users.profileTitle')}</h2>
            <UserStatus user={user} />
          </div>
          {canManage ? null : <p className="text-muted-foreground">{t('users.readOnly')}</p>}
          <UserProfileForm user={user} editable={canManage} />
        </Card>

        <Card className="space-y-3 p-4">
          <div>
            <h2 className="text-sm font-semibold">{t('users.rolesTitle')}</h2>
            <p className="mt-0.5 text-muted-foreground">
              {isSelf && canManage ? t('users.selfNote') : t('users.rolesHelp')}
            </p>
          </div>
          {canManage && !isSelf ? (
            <UserRolesForm
              user={user}
              roles={roles.data?.roles ?? []}
              locations={locations.data?.locations ?? []}
            />
          ) : (
            <ul className="space-y-1">
              {user.roles.map(({ role, location }) => (
                <li key={`${role.id}:${location?.id ?? 'all'}`}>
                  {roleLabel(t, role)}
                  <span className="text-muted-foreground">
                    {' · '}
                    {location?.name ?? t('users.allLocations')}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {canManage && !isSelf ? (
          <Card className="space-y-3 p-4">
            <h2 className="text-sm font-semibold">{t('users.accessTitle')}</h2>
            <UserActions user={user} canSignOut={hasPermission(me, PERMISSIONS.SESSION_MANAGE)} />
          </Card>
        ) : null}
      </div>
    </>
  );
}
