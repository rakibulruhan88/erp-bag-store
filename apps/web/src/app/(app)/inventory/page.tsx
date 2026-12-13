import { hasPermission, LEVEL_STATUSES, PERMISSIONS, type StockRow } from '@bag-erp/shared';
import { Boxes, History, Plus, Search } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { Button } from '@/components/ui/button';
import { ButtonLink } from '@/components/ui/button-link';
import { Card, CardNotice } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { Pagination } from '@/components/ui/pagination';
import { Select } from '@/components/ui/select';
import { StatusBadge } from '@/components/ui/status-badge';
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table';
import { ReorderLevelInput } from '@/features/inventory/reorder-level-input';
import { serverApi } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatNumber } from '@/lib/format';
import { requireUser } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('stock');
  return { title: t('title') };
}

type Status = (typeof LEVEL_STATUSES)[number];
const UUID = /^[0-9a-f-]{36}$/i;

const isLow = (row: StockRow, locationId: string) => {
  const level = row.reorderLevels[locationId];
  return level !== undefined && (row.quantities[locationId] ?? 0) <= level;
};

export default async function InventoryPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; search?: string; locationId?: string; status?: string }>;
}) {
  const [t, locale, me, params] = await Promise.all([
    getTranslations(),
    getLocale(),
    requireUser(),
    searchParams,
  ]);
  if (!hasPermission(me, PERMISSIONS.STOCK_VIEW)) {
    return <AccessDenied />;
  }

  const search = params.search?.trim() || undefined;
  const locationId =
    params.locationId && UUID.test(params.locationId) ? params.locationId : undefined;
  const status: Status = LEVEL_STATUSES.find((value) => value === params.status) ?? 'all';
  const page = Math.max(1, Number.parseInt(params.page ?? '1', 10) || 1);

  const api = await serverApi();
  const { data } = await api.GET('/api/v1/inventory/levels', {
    params: { query: { page, pageSize: 50, search, locationId, status } },
  });
  const locations = data?.locations ?? [];
  const rows = data?.items ?? [];
  const location = locations.find((item) => item.id === locationId);
  const canAdjustHere = location ? hasPermission(me, PERMISSIONS.STOCK_ADJUST, location.id) : false;
  const n = (value: number) => formatNumber(value, locale);

  return (
    <>
      <PageHeader
        title={t('stock.title')}
        subtitle={t('stock.subtitle')}
        actions={
          <>
            <ButtonLink href="/inventory/history">
              <History aria-hidden />
              {t('stock.historyButton')}
            </ButtonLink>
            {hasPermission(me, PERMISSIONS.STOCK_OPENING) ? (
              <ButtonLink href="/inventory/opening">{t('stock.openingButton')}</ButtonLink>
            ) : null}
            {hasPermission(me, PERMISSIONS.STOCK_ADJUST) ? (
              <ButtonLink href="/inventory/adjustments/new" variant="primary">
                <Plus aria-hidden />
                {t('stock.adjustButton')}
              </ButtonLink>
            ) : null}
          </>
        }
      />

      <Card className="overflow-hidden">
        <form action="/inventory" className="flex flex-wrap gap-2 p-3">
          <div className="relative min-w-52 flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              type="search"
              name="search"
              defaultValue={search}
              placeholder={t('stock.searchPlaceholder')}
              aria-label={t('common.search')}
              className="pl-8"
            />
          </div>
          <Select
            name="locationId"
            defaultValue={locationId ?? ''}
            aria-label={t('stock.location')}
            className="w-48"
          >
            <option value="">{t('stock.allLocations')}</option>
            {locations.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} ({item.code})
              </option>
            ))}
          </Select>
          <Select
            name="status"
            defaultValue={status}
            aria-label={t('stock.status')}
            className="w-36"
          >
            <option value="all">{t('stock.statusAll')}</option>
            <option value="low">{t('stock.statusLow')}</option>
            <option value="out">{t('stock.statusOut')}</option>
          </Select>
          <Button type="submit">{t('common.filter')}</Button>
        </form>

        {rows.length === 0 ? (
          <div className="border-t border-border">
            <CardNotice flat icon={<Boxes aria-hidden />} title={t('stock.emptyTitle')}>
              {t('stock.emptyBody')}
            </CardNotice>
          </div>
        ) : location ? (
          <Table>
            <TableHead>
              <Th>{t('stock.item')}</Th>
              <Th className="text-right">{t('stock.onHand')}</Th>
              <Th className="text-right">{t('stock.lowAt')}</Th>
              <Th>{t('stock.status')}</Th>
            </TableHead>
            <tbody>
              {rows.map((row) => {
                const qty = row.quantities[location.id] ?? 0;
                const label = [row.productName, row.variantLabel].filter(Boolean).join(' · ');
                return (
                  <Tr key={row.variantId}>
                    <ItemCell row={row} single={t('stock.single')} />
                    <Td className="text-right align-middle font-medium tabular-nums">{n(qty)}</Td>
                    <Td className="text-right align-middle tabular-nums">
                      {canAdjustHere ? (
                        <ReorderLevelInput
                          locationId={location.id}
                          variantId={row.variantId}
                          value={row.reorderLevels[location.id] ?? null}
                          label={label}
                        />
                      ) : (
                        (row.reorderLevels[location.id] ?? t('stock.notWatched'))
                      )}
                    </Td>
                    <Td className="align-middle">
                      {qty === 0 ? (
                        <StatusBadge tone="danger">{t('stock.badgeOut')}</StatusBadge>
                      ) : isLow(row, location.id) ? (
                        <StatusBadge tone="warning">{t('stock.badgeLow')}</StatusBadge>
                      ) : (
                        <StatusBadge tone="success">{t('stock.badgeOk')}</StatusBadge>
                      )}
                    </Td>
                  </Tr>
                );
              })}
            </tbody>
          </Table>
        ) : (
          <Table>
            <TableHead>
              <Th>{t('stock.item')}</Th>
              {locations.map((item) => (
                <Th key={item.id} className="text-right" title={item.name}>
                  {item.code}
                </Th>
              ))}
              <Th className="text-right">{t('stock.total')}</Th>
            </TableHead>
            <tbody>
              {rows.map((row) => (
                <Tr key={row.variantId}>
                  <ItemCell row={row} single={t('stock.single')} />
                  {locations.map((item) => {
                    const qty = row.quantities[item.id] ?? 0;
                    return (
                      <Td
                        key={item.id}
                        className={cn(
                          'text-right align-middle tabular-nums',
                          qty === 0 && 'text-muted-foreground',
                          qty > 0 && isLow(row, item.id) && 'font-medium text-warning',
                        )}
                      >
                        {n(qty)}
                      </Td>
                    );
                  })}
                  <Td className="text-right align-middle font-medium tabular-nums">
                    {n(row.total)}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}

        {data ? (
          <Pagination
            meta={data.meta}
            path="/inventory"
            params={{ search, locationId, status: status === 'all' ? undefined : status }}
          />
        ) : null}
      </Card>
    </>
  );
}

function ItemCell({ row, single }: { row: StockRow; single: string }) {
  return (
    <Td className="align-middle">
      <Link href={`/products/${row.productId}`} className="font-medium hover:underline">
        {row.productName}
      </Link>
      <span className="block text-xs text-muted-foreground">
        {row.variantLabel || single} ·{' '}
        <Link
          href={`/inventory/history?variantId=${row.variantId}`}
          lang="en"
          className="tabular-nums hover:underline"
        >
          {row.sku}
        </Link>
      </span>
    </Td>
  );
}
