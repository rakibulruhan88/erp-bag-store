import { hasGlobalPermission, PERMISSIONS } from '@bag-erp/shared';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { PageHeader } from '@/components/ui/page-header';
import { RoleForm } from '@/features/roles/role-form';
import { requireUser } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('roles');
  return { title: t('newTitle') };
}

export default async function NewRolePage() {
  const [t, me] = await Promise.all([getTranslations('roles'), requireUser()]);
  if (!hasGlobalPermission(me, PERMISSIONS.ROLE_MANAGE)) {
    return <AccessDenied />;
  }

  return (
    <>
      <PageHeader title={t('newTitle')} />
      <RoleForm />
    </>
  );
}
