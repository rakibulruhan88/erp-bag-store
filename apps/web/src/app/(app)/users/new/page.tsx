import { hasPermission, PERMISSIONS } from '@bag-erp/shared';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { PageHeader } from '@/components/ui/page-header';
import { UserCreateForm } from '@/features/users/user-create-form';
import { serverApi } from '@/lib/api';
import { requireUser } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('users');
  return { title: t('newTitle') };
}

export default async function NewUserPage() {
  const [t, me, api] = await Promise.all([getTranslations('users'), requireUser(), serverApi()]);
  if (!hasPermission(me, PERMISSIONS.USER_MANAGE)) {
    return <AccessDenied />;
  }
  const [roles, locations] = await Promise.all([
    api.GET('/api/v1/roles'),
    api.GET('/api/v1/locations'),
  ]);

  return (
    <>
      <PageHeader title={t('newTitle')} subtitle={t('newSubtitle')} />
      <UserCreateForm roles={roles.data?.roles ?? []} locations={locations.data?.locations ?? []} />
    </>
  );
}
