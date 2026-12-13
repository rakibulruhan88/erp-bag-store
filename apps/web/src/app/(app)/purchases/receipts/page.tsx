import { hasPermission, PERMISSIONS } from '@bag-erp/shared';
import { PackageCheck, Plus } from 'lucide-react';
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
import { formatMoney, formatNumber } from '@/lib/format';
import { requireUser } from '@/lib/session';

const UUID = /^[0-9a-f-]{36}$/i;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('purchasing');
  return { title: t('receiptsTitle') };
}

export default async function GoodsReceiptsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; supplierId?: string }>;
}) {
  const [t, format, locale, me, params] = await Promise.all([
    getTranslations(),
    getFormatter(),
    getLocale(),
    requireUser(),
    searchParams,
  ]);
  if (!hasPermission(me, PERMISSIONS.PURCHASE_VIEW)) {
    return <AccessDenied />;
  }
  const supplierId =
    params.supplierId && UUID.test(params.supplierId) ? params.supplierId : undefined;
  const page = Math.max(1, Number.parseInt(params.page ?? '1', 10) || 1);
  const api = await serverApi();
  const { data } = await api.GET('/api/v1/goods-receipts', {
    params: { query: { page, supplierId } },
  });
  const rows = data?.items ?? [];
  const seesCost = rows.some((row) => row.total !== undefined);

  return (
    <>
      <PageHeader
        title={t('purchasing.receiptsTitle')}
        subtitle={t('purchasing.receiptsSubtitle')}
        actions={
          hasPermission(me, PERMISSIONS.PURCHASE_RECEIVE) &&
          hasPermission(me, PERMISSIONS.COST_VIEW) ? (
            <ButtonLink href="/purchases/receipts/new" variant="primary">
              <Plus aria-hidden />
              {t('purchasing.receiveWithoutOrder')}
            </ButtonLink>
          ) : null
        }
      />
      {hasPermission(me, PERMISSIONS.PURCHASE_RECEIVE) &&
      !hasPermission(me, PERMISSIONS.COST_VIEW) ? (
        <p className="mb-4 rounded-md bg-info-subtle px-3 py-2 text-info">
          {t('purchasing.receiveFromOrderHint')}{' '}
          <Link href="/purchases/orders" className="font-medium underline">
            {t('nav.purchaseOrders')}
          </Link>
        </p>
      ) : null}
      <Card className="overflow-hidden">
        {rows.length === 0 ? (
          <CardNotice flat icon={<PackageCheck aria-hidden />} title={t('purchasing.noReceipts')}>
            {t('purchasing.noReceiptsBody')}
          </CardNotice>
        ) : (
          <Table>
            <TableHead>
              <Th>{t('purchasing.receipt')}</Th>
              <Th>{t('purchasing.supplier')}</Th>
              <Th>{t('purchasing.receivedAt')}</Th>
              <Th className="text-right">{t('purchasing.units')}</Th>
              {seesCost ? <Th className="text-right">{t('purchasing.total')}</Th> : null}
              <Th>{t('purchasing.status')}</Th>
            </TableHead>
            <tbody>
              {rows.map((row) => (
                <Tr key={row.id} className="transition-colors duration-150 hover:bg-surface-muted">
                  <Td className="whitespace-nowrap">
                    <Link
                      href={`/purchases/receipts/${row.id}`}
                      lang="en"
                      className="tabular-nums font-medium hover:underline"
                    >
                      {row.number}
                    </Link>
                    <span className="block text-xs text-muted-foreground tabular-nums">
                      {format.dateTime(new Date(row.receivedAt), { dateStyle: 'medium' })}
                      {row.order ? ` · ${row.order.number}` : ''}
                    </span>
                  </Td>
                  <Td>
                    {row.supplier.name}
                    {row.supplierBillNo ? (
                      <span className="block text-xs text-muted-foreground">
                        {row.supplierBillNo}
                      </span>
                    ) : null}
                  </Td>
                  <Td className="whitespace-nowrap">{row.location.name}</Td>
                  <Td className="text-right tabular-nums">{formatNumber(row.units, locale)}</Td>
                  {seesCost ? (
                    <Td className="text-right tabular-nums">
                      {row.total ? formatMoney(row.total, locale) : '—'}
                    </Td>
                  ) : null}
                  <Td>
                    <DocumentStatusBadge status={row.status} />
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
        {data ? (
          <Pagination meta={data.meta} path="/purchases/receipts" params={{ supplierId }} />
        ) : null}
      </Card>
    </>
  );
}
