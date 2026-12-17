import { hasPermission, PERMISSIONS, type StockValueFigures } from '@bag-erp/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { FilterForm } from '@/components/ui/filter-form';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { Select } from '@/components/ui/select';
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table';
import { loadStockLocations } from '@/features/inventory/stock-locations';
import { serverApi } from '@/lib/api';
import { formatMoney, formatNumber } from '@/lib/format';
import { requireUser } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('stockValue');
  return { title: t('title') };
}

const UUID = /^[0-9a-f-]{36}$/i;

export default async function StockValuePage({
  searchParams,
}: {
  searchParams: Promise<{ locationId?: string }>;
}) {
  const [t, locale, me, params] = await Promise.all([
    getTranslations(),
    getLocale(),
    requireUser(),
    searchParams,
  ]);
  if (!hasPermission(me, PERMISSIONS.STOCK_VIEW) || !hasPermission(me, PERMISSIONS.COST_VIEW)) {
    return <AccessDenied />;
  }
  const api = await serverApi();
  const locationId =
    params.locationId && UUID.test(params.locationId) ? params.locationId : undefined;
  const [{ data }, locations] = await Promise.all([
    api.GET('/api/v1/inventory/value', { params: { query: { locationId } } }),
    loadStockLocations(api),
  ]);
  const n = (value: number) => formatNumber(value, locale);
  const money = (value: string) => formatMoney(value, locale);

  const figureCells = (row: StockValueFigures) => (
    <>
      <Td className="text-right tabular-nums">{n(row.units)}</Td>
      <Td className="text-right tabular-nums">{money(row.costValue)}</Td>
      <Td className="text-right tabular-nums">{money(row.retailValue)}</Td>
      <Td className="text-right tabular-nums">{money(row.potentialProfit)}</Td>
    </>
  );
  const figureHeads = (
    <>
      <Th className="text-right">{t('stockValue.units')}</Th>
      <Th className="text-right">{t('stockValue.atCost')}</Th>
      <Th className="text-right">{t('stockValue.atRetail')}</Th>
      <Th className="text-right">{t('stockValue.profit')}</Th>
    </>
  );

  return (
    <>
      <PageHeader title={t('stockValue.title')} subtitle={t('stockValue.subtitle')} />

      <FilterForm action="/inventory/value" className="mb-4">
        <Select
          name="locationId"
          defaultValue={locationId ?? ''}
          aria-label={t('stock.location')}
          className="w-56"
        >
          <option value="">{t('stockValue.allLocations')}</option>
          {locations.map((location) => (
            <option key={location.id} value={location.id}>
              {location.name}
            </option>
          ))}
        </Select>
        <Button type="submit">{t('common.filter')}</Button>
      </FilterForm>

      {data ? (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Figure label={t('stockValue.atCost')} value={money(data.totals.costValue)} />
            <Figure label={t('stockValue.atRetail')} value={money(data.totals.retailValue)} />
            <Figure label={t('stockValue.profit')} value={money(data.totals.potentialProfit)} />
            <Figure label={t('stockValue.units')} value={n(data.totals.units)} />
          </div>
          {data.totals.units > data.totals.costedUnits ? (
            <p className="text-muted-foreground">
              {t('stockValue.uncostedNote', {
                count: n(data.totals.units - data.totals.costedUnits),
              })}
            </p>
          ) : null}

          <Card className="overflow-hidden">
            <h2 className="p-4 pb-3 text-sm font-semibold">{t('stockValue.byLocation')}</h2>
            <Table>
              <TableHead>
                <Th>{t('stock.location')}</Th>
                {figureHeads}
              </TableHead>
              <tbody>
                {data.byLocation.map((row) => (
                  <Tr key={row.location.id}>
                    <Td>{row.location.name}</Td>
                    {figureCells(row)}
                  </Tr>
                ))}
                {data.inTransit && data.inTransit.units > 0 ? (
                  <Tr>
                    <Td>
                      <Link href="/transfers?view=transit" className="text-link hover:underline">
                        {t('stockValue.inTransit')}
                      </Link>
                    </Td>
                    {figureCells(data.inTransit)}
                  </Tr>
                ) : null}
              </tbody>
            </Table>
            {data.inTransit && data.inTransit.units > 0 ? (
              <p className="border-t border-border px-4 py-2.5 text-xs text-muted-foreground">
                {t('stockValue.inTransitNote')}
              </p>
            ) : null}
          </Card>

          <Card className="overflow-hidden">
            <h2 className="p-4 pb-3 text-sm font-semibold">{t('stockValue.byCategory')}</h2>
            {data.byCategory.length === 0 ? (
              <p className="border-t border-border px-4 py-8 text-center text-muted-foreground">
                {t('stockValue.empty')}
              </p>
            ) : (
              <Table>
                <TableHead>
                  <Th>{t('stockValue.category')}</Th>
                  {figureHeads}
                </TableHead>
                <tbody>
                  {data.byCategory.map((row) => (
                    <Tr key={row.categoryId}>
                      <Td>{row.name}</Td>
                      {figureCells(row)}
                    </Tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>
        </div>
      ) : (
        <Card className="p-4 text-muted-foreground">{t('errors.UNEXPECTED')}</Card>
      )}
    </>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <Card className="space-y-1 p-4">
      <p className="text-muted-foreground">{label}</p>
      <p className="text-xl font-semibold tabular-nums">{value}</p>
    </Card>
  );
}
