import {
  hasPermission,
  PERMISSIONS,
  STOCK_COUNT_STATUSES,
  type StockCountStatus,
} from '@bag-erp/shared';
import { Plus, ScanBarcode } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { getFormatter, getLocale, getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { FilterForm } from '@/components/ui/filter-form';
import { Button } from '@/components/ui/button';
import { ButtonLink } from '@/components/ui/button-link';
import { Card, CardNotice } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { Pagination } from '@/components/ui/pagination';
import { Select } from '@/components/ui/select';
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table';
import { AdjustmentStatusBadge } from '@/features/inventory/adjustment-status';
import { CountStatusBadge } from '@/features/inventory/count-status';
import { serverApi } from '@/lib/api';
import { formatNumber } from '@/lib/format';
import { requireUser } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('counts');
  return { title: t('title') };
}

export default async function StockCountsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; status?: string }>;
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
  const status: StockCountStatus | undefined = STOCK_COUNT_STATUSES.find(
    (value) => value === params.status,
  );
  const page = Math.max(1, Number.parseInt(params.page ?? '1', 10) || 1);
  const api = await serverApi();
  const { data } = await api.GET('/api/v1/inventory/counts', {
    params: { query: { page, status } },
  });
  const rows = data?.items ?? [];
  const n = (value: number) => formatNumber(value, locale);

  return (
    <>
      <PageHeader
        title={t('counts.title')}
        subtitle={t('counts.subtitle')}
        actions={
          hasPermission(me, PERMISSIONS.STOCK_ADJUST) ? (
            <ButtonLink href="/inventory/counts/new" variant="primary">
              <Plus aria-hidden />
              {t('counts.new')}
            </ButtonLink>
          ) : null
        }
      />

      <Card className="overflow-hidden">
        <FilterForm action="/inventory/counts" className="p-3">
          <Select
            name="status"
            defaultValue={status ?? ''}
            aria-label={t('counts.status')}
            className="w-44"
          >
            <option value="">{t('counts.statusAll')}</option>
            {STOCK_COUNT_STATUSES.map((value) => (
              <option key={value} value={value}>
                {t(`counts.statuses.${value}`)}
              </option>
            ))}
          </Select>
          <Button type="submit">{t('common.filter')}</Button>
        </FilterForm>

        {rows.length === 0 ? (
          <div className="border-t border-border">
            <CardNotice flat icon={<ScanBarcode aria-hidden />} title={t('counts.emptyTitle')}>
              {t('counts.emptyBody')}
            </CardNotice>
          </div>
        ) : (
          <Table>
            <TableHead>
              <Th>{t('counts.number')}</Th>
              <Th>{t('stock.location')}</Th>
              <Th className="text-right">{t('counts.items')}</Th>
              <Th className="text-right">{t('counts.units')}</Th>
              <Th>{t('counts.started')}</Th>
              <Th>{t('counts.status')}</Th>
              <Th>{t('counts.adjustment')}</Th>
            </TableHead>
            <tbody>
              {rows.map((row) => (
                <Tr key={row.id} className="transition-colors duration-150 hover:bg-surface-muted">
                  <Td className="whitespace-nowrap">
                    <Link
                      href={`/inventory/counts/${row.id}`}
                      lang="en"
                      className="tabular-nums font-medium hover:underline"
                    >
                      {row.number}
                    </Link>
                  </Td>
                  <Td className="whitespace-nowrap">{row.location.name}</Td>
                  <Td className="text-right tabular-nums">{n(row.itemCount)}</Td>
                  <Td className="text-right tabular-nums">{n(row.unitsCounted)}</Td>
                  <Td className="text-muted-foreground">
                    {row.startedBy?.fullName ?? '—'}
                    <span className="block text-xs tabular-nums">
                      {format.dateTime(new Date(row.startedAt), {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </span>
                  </Td>
                  <Td>
                    <CountStatusBadge status={row.status} />
                  </Td>
                  <Td className="whitespace-nowrap">
                    {row.adjustment ? (
                      <span className="flex items-center gap-2">
                        <Link
                          href={`/inventory/adjustments/${row.adjustment.id}`}
                          lang="en"
                          className="tabular-nums text-link hover:underline"
                        >
                          {row.adjustment.number}
                        </Link>
                        <AdjustmentStatusBadge status={row.adjustment.status} />
                      </span>
                    ) : row.status === 'SUBMITTED' ? (
                      <span className="text-muted-foreground">{t('counts.noDifferences')}</span>
                    ) : (
                      '—'
                    )}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
        {data ? <Pagination meta={data.meta} path="/inventory/counts" params={{ status }} /> : null}
      </Card>
    </>
  );
}
