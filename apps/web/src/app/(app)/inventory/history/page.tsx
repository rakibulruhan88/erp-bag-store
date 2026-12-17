import { hasPermission, PERMISSIONS } from '@bag-erp/shared';
import { History } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { getFormatter, getLocale, getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { FilterForm } from '@/components/ui/filter-form';
import { Button } from '@/components/ui/button';
import { Card, CardNotice } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { Pagination } from '@/components/ui/pagination';
import { Select } from '@/components/ui/select';
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table';
import { serverApi } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatMoney, formatNumber } from '@/lib/format';
import { requireUser } from '@/lib/session';

/** Where each kind of document that moves stock is shown. */
const DOCUMENT_PAGES: Partial<Record<string, string>> = {
  stock_adjustment: '/inventory/adjustments',
  sale: '/sales',
  sale_return: '/sale-returns',
  stock_transfer: '/transfers',
  goods_receipt: '/purchases/receipts',
  purchase_return: '/purchases/returns',
  production_receipt: '/production',
};

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('stockHistory');
  return { title: t('title') };
}

const UUID = /^[0-9a-f-]{36}$/i;

export default async function StockHistoryPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; locationId?: string; variantId?: string }>;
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
  const locationId =
    params.locationId && UUID.test(params.locationId) ? params.locationId : undefined;
  const variantId = params.variantId && UUID.test(params.variantId) ? params.variantId : undefined;
  const page = Math.max(1, Number.parseInt(params.page ?? '1', 10) || 1);

  const api = await serverApi();
  const [movements, levels] = await Promise.all([
    api.GET('/api/v1/inventory/movements', {
      params: { query: { page, pageSize: 50, locationId, variantId } },
    }),
    api.GET('/api/v1/inventory/levels', { params: { query: { pageSize: 1 } } }),
  ]);
  const rows = movements.data?.items ?? [];
  const showsCost = rows.some((row) => row.unitCost !== undefined);
  const n = (value: number) => formatNumber(value, locale);
  const item = variantId ? rows[0]?.variant : undefined;

  return (
    <>
      <PageHeader title={t('stockHistory.title')} subtitle={t('stockHistory.subtitle')} />

      <Card className="overflow-hidden">
        <FilterForm action="/inventory/history" className="p-3">
          {variantId ? <input type="hidden" name="variantId" value={variantId} /> : null}
          <Select
            name="locationId"
            defaultValue={locationId ?? ''}
            aria-label={t('stock.location')}
            className="w-48"
          >
            <option value="">{t('stock.allLocations')}</option>
            {(levels.data?.locations ?? []).map((location) => (
              <option key={location.id} value={location.id}>
                {location.name} ({location.code})
              </option>
            ))}
          </Select>
          <Button type="submit">{t('common.filter')}</Button>
          {variantId ? (
            <span className="ml-auto flex items-center gap-3 text-muted-foreground">
              {item ? (
                <span>
                  {item.productName}
                  {item.variantLabel ? ` · ${item.variantLabel}` : ''} ·{' '}
                  <span lang="en" className="whitespace-nowrap tabular-nums">
                    {item.sku}
                  </span>
                </span>
              ) : null}
              <Link
                href={
                  locationId ? `/inventory/history?locationId=${locationId}` : '/inventory/history'
                }
                className="text-link hover:underline"
              >
                {t('stockHistory.clearItem')}
              </Link>
            </span>
          ) : null}
        </FilterForm>

        {rows.length === 0 ? (
          <div className="border-t border-border">
            <CardNotice flat icon={<History aria-hidden />} title={t('stockHistory.emptyTitle')}>
              {t('stockHistory.emptyBody')}
            </CardNotice>
          </div>
        ) : (
          <Table>
            <TableHead>
              <Th>{t('stockHistory.date')}</Th>
              <Th>{t('stock.item')}</Th>
              <Th>{t('stock.location')}</Th>
              <Th>{t('stockHistory.kind')}</Th>
              <Th className="text-right">{t('stockHistory.change')}</Th>
              <Th className="text-right">{t('stockHistory.after')}</Th>
              {showsCost ? <Th className="text-right">{t('stockHistory.unitCost')}</Th> : null}
            </TableHead>
            <tbody>
              {rows.map((row) => (
                <Tr key={row.id}>
                  <Td className="w-32 tabular-nums">
                    <span className="whitespace-nowrap">
                      {format.dateTime(new Date(row.createdAt), { dateStyle: 'medium' })}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {format.dateTime(new Date(row.createdAt), { timeStyle: 'short' })}
                      {row.by ? ` · ${row.by.fullName}` : null}
                    </span>
                  </Td>
                  <Td className="min-w-40">
                    <Link
                      href={`/inventory/history?variantId=${row.variant.id}`}
                      className="hover:underline"
                    >
                      {row.variant.productName}
                    </Link>
                    <span className="block text-xs text-muted-foreground">
                      {row.variant.variantLabel || t('stock.single')} ·{' '}
                      <span lang="en" className="whitespace-nowrap tabular-nums">
                        {row.variant.sku}
                      </span>
                    </span>
                  </Td>
                  <Td className="whitespace-nowrap">{row.location.code}</Td>
                  <Td>
                    {t(`stock.kinds.${row.kind}`)}
                    {row.reference ? (
                      DOCUMENT_PAGES[row.reference.type] ? (
                        <Link
                          href={`${DOCUMENT_PAGES[row.reference.type]}/${row.reference.id}`}
                          lang="en"
                          className="block text-xs text-link tabular-nums hover:underline"
                        >
                          {row.reference.label}
                        </Link>
                      ) : (
                        <span
                          lang="en"
                          className="block text-xs text-muted-foreground tabular-nums"
                        >
                          {row.reference.label}
                        </span>
                      )
                    ) : null}
                  </Td>
                  <Td
                    className={cn(
                      'text-right font-medium tabular-nums',
                      row.quantity > 0 ? 'text-success' : 'text-danger',
                    )}
                  >
                    {row.quantity > 0 ? `+${n(row.quantity)}` : `−${n(-row.quantity)}`}
                  </Td>
                  <Td className="text-right tabular-nums">{n(row.qtyAfter)}</Td>
                  {showsCost ? (
                    <Td className="text-right whitespace-nowrap text-muted-foreground tabular-nums">
                      {row.unitCost ? formatMoney(row.unitCost, locale) : '—'}
                    </Td>
                  ) : null}
                </Tr>
              ))}
            </tbody>
          </Table>
        )}

        {movements.data ? (
          <Pagination
            meta={movements.data.meta}
            path="/inventory/history"
            params={{ locationId, variantId }}
          />
        ) : null}
      </Card>
    </>
  );
}
