import {
  hasPermission,
  PERMISSIONS,
  PURCHASE_ORDER_STATUSES,
  type PurchaseOrderStatus,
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
import { OrderStatusBadge } from '@/features/purchasing/statuses';
import { serverApi } from '@/lib/api';
import { formatMoney, formatNumber } from '@/lib/format';
import { requireUser } from '@/lib/session';

const UUID = /^[0-9a-f-]{36}$/i;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('purchasing');
  return { title: t('ordersTitle') };
}

export default async function PurchaseOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; status?: string; supplierId?: string }>;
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
  const status: PurchaseOrderStatus | undefined = PURCHASE_ORDER_STATUSES.find(
    (value) => value === params.status,
  );
  const supplierId =
    params.supplierId && UUID.test(params.supplierId) ? params.supplierId : undefined;
  const page = Math.max(1, Number.parseInt(params.page ?? '1', 10) || 1);
  const api = await serverApi();
  const { data } = await api.GET('/api/v1/purchase-orders', {
    params: { query: { page, status, supplierId } },
  });
  const rows = data?.items ?? [];
  const n = (value: number) => formatNumber(value, locale);

  return (
    <>
      <PageHeader
        title={t('purchasing.ordersTitle')}
        subtitle={t('purchasing.ordersSubtitle')}
        actions={
          hasPermission(me, PERMISSIONS.PURCHASE_ORDER) ? (
            <ButtonLink
              href={
                supplierId
                  ? `/purchases/orders/new?supplierId=${supplierId}`
                  : '/purchases/orders/new'
              }
              variant="primary"
            >
              <Plus aria-hidden />
              {t('purchasing.newOrder')}
            </ButtonLink>
          ) : null
        }
      />
      <Card className="overflow-hidden">
        <FilterForm action="/purchases/orders" className="p-3">
          {supplierId ? <input type="hidden" name="supplierId" value={supplierId} /> : null}
          <Select
            name="status"
            defaultValue={status ?? ''}
            aria-label={t('purchasing.status')}
            className="w-44"
          >
            <option value="">{t('purchasing.allOrders')}</option>
            {PURCHASE_ORDER_STATUSES.map((value) => (
              <option key={value} value={value}>
                {t(`purchasing.orderStatuses.${value}`)}
              </option>
            ))}
          </Select>
          <Button type="submit">{t('common.filter')}</Button>
        </FilterForm>
        {rows.length === 0 ? (
          <div className="border-t border-border">
            <CardNotice flat icon={<ClipboardList aria-hidden />} title={t('purchasing.noOrders')}>
              {t('purchasing.noOrdersBody')}
            </CardNotice>
          </div>
        ) : (
          <Table>
            <TableHead>
              <Th>{t('purchasing.order')}</Th>
              <Th>{t('purchasing.supplier')}</Th>
              <Th>{t('purchasing.deliverTo')}</Th>
              <Th className="text-right">{t('purchasing.receivedOfOrdered')}</Th>
              {rows.some((row) => row.total !== undefined) ? (
                <Th className="text-right">{t('purchasing.total')}</Th>
              ) : null}
              <Th>{t('purchasing.status')}</Th>
            </TableHead>
            <tbody>
              {rows.map((row) => (
                <Tr key={row.id} className="transition-colors duration-150 hover:bg-surface-muted">
                  <Td className="whitespace-nowrap">
                    <Link
                      href={`/purchases/orders/${row.id}`}
                      lang="en"
                      className="tabular-nums font-medium hover:underline"
                    >
                      {row.number}
                    </Link>
                    <span className="block text-xs text-muted-foreground tabular-nums">
                      {format.dateTime(new Date(row.createdAt), { dateStyle: 'medium' })}
                    </span>
                  </Td>
                  <Td>{row.supplier.name}</Td>
                  <Td className="whitespace-nowrap">{row.location.name}</Td>
                  <Td className="text-right tabular-nums">
                    {n(row.receivedUnits)} / {n(row.orderedUnits)}
                  </Td>
                  {row.total !== undefined ? (
                    <Td className="text-right tabular-nums">
                      {row.total ? formatMoney(row.total, locale) : '—'}
                    </Td>
                  ) : null}
                  <Td>
                    <OrderStatusBadge status={row.status} />
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
        {data ? (
          <Pagination meta={data.meta} path="/purchases/orders" params={{ status, supplierId }} />
        ) : null}
      </Card>
    </>
  );
}
