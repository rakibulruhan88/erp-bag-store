import { hasPermission, PERMISSIONS } from '@bag-erp/shared';
import { Factory, Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { getFormatter, getLocale, getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { ButtonLink } from '@/components/ui/button-link';
import { Card, CardNotice } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { Pagination } from '@/components/ui/pagination';
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table';
import { DocumentStatusBadge } from '@/features/purchasing/statuses';
import { serverApi } from '@/lib/api';
import { formatNumber } from '@/lib/format';
import { requireUser } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('production');
  return { title: t('title') };
}

export default async function ProductionPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const [t, format, locale, me, params] = await Promise.all([
    getTranslations(),
    getFormatter(),
    getLocale(),
    requireUser(),
    searchParams,
  ]);
  if (!hasPermission(me, PERMISSIONS.STOCK_VIEW)) {
    return <AccessDenied />;
  }
  const page = Math.max(1, Number.parseInt(params.page ?? '1', 10) || 1);
  const api = await serverApi();
  const { data } = await api.GET('/api/v1/production-receipts', { params: { query: { page } } });
  const rows = data?.items ?? [];

  return (
    <>
      <PageHeader
        title={t('production.title')}
        subtitle={t('production.subtitle')}
        actions={
          hasPermission(me, PERMISSIONS.PRODUCTION_RECEIVE) ? (
            <ButtonLink href="/production/new" variant="primary">
              <Plus aria-hidden />
              {t('production.new')}
            </ButtonLink>
          ) : null
        }
      />
      <Card className="overflow-hidden">
        {rows.length === 0 ? (
          <CardNotice flat icon={<Factory aria-hidden />} title={t('production.emptyTitle')}>
            {t('production.emptyBody')}
          </CardNotice>
        ) : (
          <Table>
            <TableHead>
              <Th>{t('production.receipt')}</Th>
              <Th>{t('production.putInto')}</Th>
              <Th className="text-right">{t('purchasing.units')}</Th>
              <Th>{t('purchasing.createdBy')}</Th>
              <Th>{t('purchasing.status')}</Th>
            </TableHead>
            <tbody>
              {rows.map((row) => (
                <Tr key={row.id} className="transition-colors duration-150 hover:bg-surface-muted">
                  <Td className="whitespace-nowrap">
                    <Link
                      href={`/production/${row.id}`}
                      lang="en"
                      className="tabular-nums font-medium hover:underline"
                    >
                      {row.number}
                    </Link>
                    <span className="block text-xs text-muted-foreground tabular-nums">
                      {format.dateTime(new Date(row.createdAt), { dateStyle: 'medium' })}
                    </span>
                  </Td>
                  <Td className="whitespace-nowrap">{row.location.name}</Td>
                  <Td className="text-right tabular-nums">{formatNumber(row.units, locale)}</Td>
                  <Td className="text-muted-foreground">{row.createdBy?.fullName ?? '—'}</Td>
                  <Td>
                    <DocumentStatusBadge status={row.status} />
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
        {data ? <Pagination meta={data.meta} path="/production" params={{}} /> : null}
      </Card>
    </>
  );
}
