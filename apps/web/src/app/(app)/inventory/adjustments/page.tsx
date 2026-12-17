import {
  ADJUSTMENT_STATUSES,
  hasPermission,
  PERMISSIONS,
  type AdjustmentStatus,
} from '@bag-erp/shared';
import { ClipboardList, Plus } from 'lucide-react';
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
import { serverApi } from '@/lib/api';
import { formatNumber } from '@/lib/format';
import { requireUser } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('adjustments');
  return { title: t('title') };
}

export default async function AdjustmentsPage({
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
  const status: AdjustmentStatus | undefined = ADJUSTMENT_STATUSES.find(
    (value) => value === params.status,
  );
  const page = Math.max(1, Number.parseInt(params.page ?? '1', 10) || 1);
  const api = await serverApi();
  const { data } = await api.GET('/api/v1/inventory/adjustments', {
    params: { query: { page, status } },
  });
  const rows = data?.items ?? [];
  const n = (value: number) => formatNumber(value, locale);

  return (
    <>
      <PageHeader
        title={t('adjustments.title')}
        subtitle={t('adjustments.subtitle')}
        actions={
          hasPermission(me, PERMISSIONS.STOCK_ADJUST) ? (
            <ButtonLink href="/inventory/adjustments/new" variant="primary">
              <Plus aria-hidden />
              {t('adjustments.new')}
            </ButtonLink>
          ) : null
        }
      />

      <Card className="overflow-hidden">
        <FilterForm action="/inventory/adjustments" className="p-3">
          <Select
            name="status"
            defaultValue={status ?? ''}
            aria-label={t('adjustments.status')}
            className="w-44"
          >
            <option value="">{t('adjustments.statusAll')}</option>
            {ADJUSTMENT_STATUSES.map((value) => (
              <option key={value} value={value}>
                {t(`adjustments.statuses.${value}`)}
              </option>
            ))}
          </Select>
          <Button type="submit">{t('common.filter')}</Button>
        </FilterForm>

        {rows.length === 0 ? (
          <div className="border-t border-border">
            <CardNotice
              flat
              icon={<ClipboardList aria-hidden />}
              title={t('adjustments.emptyTitle')}
            >
              {t('adjustments.emptyBody')}
            </CardNotice>
          </div>
        ) : (
          <Table>
            <TableHead>
              <Th>{t('adjustments.number')}</Th>
              <Th>{t('stock.location')}</Th>
              <Th>{t('adjustments.reason')}</Th>
              <Th className="text-right">{t('adjustments.items')}</Th>
              <Th className="text-right">{t('adjustments.net')}</Th>
              <Th>{t('adjustments.requested')}</Th>
              <Th>{t('adjustments.status')}</Th>
            </TableHead>
            <tbody>
              {rows.map((row) => (
                <Tr key={row.id} className="transition-colors duration-150 hover:bg-surface-muted">
                  <Td className="whitespace-nowrap">
                    <Link
                      href={`/inventory/adjustments/${row.id}`}
                      lang="en"
                      className="tabular-nums font-medium hover:underline"
                    >
                      {row.number}
                    </Link>
                  </Td>
                  <Td className="whitespace-nowrap">{row.location.code}</Td>
                  <Td>{t(`adjustments.reasons.${row.reason}`)}</Td>
                  <Td className="text-right tabular-nums">{n(row.lineCount)}</Td>
                  <Td className="text-right tabular-nums">
                    {row.netQuantity > 0
                      ? `+${n(row.netQuantity)}`
                      : row.netQuantity < 0
                        ? `−${n(-row.netQuantity)}`
                        : n(0)}
                  </Td>
                  <Td className="text-muted-foreground">
                    {row.requestedBy?.fullName ?? '—'}
                    <span className="block text-xs tabular-nums">
                      {format.dateTime(new Date(row.requestedAt), {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </span>
                  </Td>
                  <Td>
                    <AdjustmentStatusBadge status={row.status} />
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
        {data ? (
          <Pagination meta={data.meta} path="/inventory/adjustments" params={{ status }} />
        ) : null}
      </Card>
    </>
  );
}
