import { hasPermission, LEVEL_STATUSES, PERMISSIONS } from '@bag-erp/shared';
import { Boxes, History, Plus, Search } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { Button } from '@/components/ui/button';
import { ButtonLink } from '@/components/ui/button-link';
import { Card, CardNotice } from '@/components/ui/card';
import { ClearFilter } from '@/components/ui/clear-filter';
import { FilterForm } from '@/components/ui/filter-form';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { Pagination } from '@/components/ui/pagination';
import { Select } from '@/components/ui/select';
import { StockTable } from '@/features/inventory/stock-table';
import { serverApi } from '@/lib/api';
import { requireUser } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('stock');
  return { title: t('title') };
}

type Status = (typeof LEVEL_STATUSES)[number];
const UUID = /^[0-9a-f-]{36}$/i;

export default async function InventoryPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; search?: string; locationId?: string; status?: string }>;
}) {
  const [t, me, params] = await Promise.all([getTranslations(), requireUser(), searchParams]);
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
  const filtered = Boolean(search || locationId) || status !== 'all';
  const canAdjustHere = location ? hasPermission(me, PERMISSIONS.STOCK_ADJUST, location.id) : false;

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
        <FilterForm action="/inventory" className="p-3">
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
          {filtered ? <ClearFilter href="/inventory" /> : null}
        </FilterForm>

        {rows.length === 0 ? (
          <div className="border-t border-border">
            <CardNotice
              flat
              icon={<Boxes aria-hidden />}
              title={t('stock.emptyTitle')}
              action={
                filtered ? (
                  <ButtonLink href="/inventory">{t('common.clearFilter')}</ButtonLink>
                ) : null
              }
            >
              {t('stock.emptyBody')}
            </CardNotice>
          </div>
        ) : (
          <StockTable
            key={[search, locationId, status, page].join('|')}
            rows={rows}
            locations={locations}
            location={location ?? null}
            canAdjustHere={canAdjustHere}
            startOpen={Boolean(search) || status !== 'all'}
          />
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
