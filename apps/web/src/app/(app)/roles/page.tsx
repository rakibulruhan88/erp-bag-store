import { hasGlobalPermission, hasPermission, PERMISSIONS } from '@bag-erp/shared';
import { Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { ButtonLink } from '@/components/ui/button-link';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { StatusBadge } from '@/components/ui/status-badge';
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table';
import { serverApi } from '@/lib/api';
import { formatNumber } from '@/lib/format';
import { roleLabel } from '@/lib/labels';
import { requireUser } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('roles');
  return { title: t('title') };
}

export default async function RolesPage() {
  const [t, locale, me, api] = await Promise.all([
    getTranslations(),
    getLocale(),
    requireUser(),
    serverApi(),
  ]);
  if (!hasPermission(me, PERMISSIONS.USER_VIEW)) {
    return <AccessDenied />;
  }
  const { data } = await api.GET('/api/v1/roles');
  const roles = data?.roles ?? [];

  return (
    <>
      <PageHeader
        title={t('roles.title')}
        subtitle={t('roles.subtitle')}
        actions={
          hasGlobalPermission(me, PERMISSIONS.ROLE_MANAGE) ? (
            <ButtonLink href="/roles/new" variant="primary">
              <Plus aria-hidden />
              {t('roles.new')}
            </ButtonLink>
          ) : null
        }
      />

      <Card className="overflow-hidden">
        <Table>
          <TableHead>
            <Th>{t('roles.name')}</Th>
            <Th>{t('roles.type')}</Th>
            <Th>{t('roles.twoFactor')}</Th>
            <Th className="text-right">{t('roles.permissionCount')}</Th>
            <Th className="text-right">{t('roles.userCount')}</Th>
          </TableHead>
          <tbody>
            {roles.map((role) => (
              <Tr key={role.id} className="transition-colors duration-150 hover:bg-surface-muted">
                <Td>
                  <Link href={`/roles/${role.id}`} className="font-medium hover:underline">
                    {roleLabel(t, role)}
                  </Link>
                </Td>
                <Td className="text-muted-foreground">
                  {role.isSystem ? t('roles.builtIn') : t('roles.custom')}
                </Td>
                <Td>
                  <StatusBadge tone={role.requiresMfa ? 'info' : 'neutral'}>
                    {role.requiresMfa ? t('roles.required') : t('roles.optional')}
                  </StatusBadge>
                </Td>
                <Td className="text-right tabular-nums">
                  {formatNumber(role.permissions.length, locale)}
                </Td>
                <Td className="text-right tabular-nums">{formatNumber(role.userCount, locale)}</Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      </Card>
    </>
  );
}
