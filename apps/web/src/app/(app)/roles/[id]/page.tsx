import { hasGlobalPermission, hasPermission, PERMISSIONS } from '@bag-erp/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { PageHeader } from '@/components/ui/page-header';
import { DiscountLimitCard } from '@/features/roles/discount-limit-card';
import { RoleForm } from '@/features/roles/role-form';
import { serverApi } from '@/lib/api';
import { roleLabel } from '@/lib/labels';
import { requireUser } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('roles');
  return { title: t('title') };
}

export default async function RolePage({ params }: { params: Promise<{ id: string }> }) {
  const [t, me, api, { id }] = await Promise.all([
    getTranslations(),
    requireUser(),
    serverApi(),
    params,
  ]);
  if (!hasPermission(me, PERMISSIONS.USER_VIEW)) {
    return <AccessDenied />;
  }

  const { data } = await api.GET('/api/v1/roles');
  const role = data?.roles.find((candidate) => candidate.id === id);
  if (!role) {
    notFound();
  }
  const readOnly = role.isSystem || !hasGlobalPermission(me, PERMISSIONS.ROLE_MANAGE);

  return (
    <>
      <PageHeader
        title={readOnly ? roleLabel(t, role) : t('roles.editTitle')}
        subtitle={readOnly ? t('roles.viewTitle') : role.name}
      />
      <div className="space-y-4">
        <DiscountLimitCard
          role={role}
          editable={hasGlobalPermission(me, PERMISSIONS.ROLE_MANAGE)}
        />
        <RoleForm role={role} readOnly={readOnly} />
      </div>
    </>
  );
}
