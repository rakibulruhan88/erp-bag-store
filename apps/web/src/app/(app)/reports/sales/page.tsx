import {
  hasPermission,
  isZeroMoney,
  PERMISSIONS,
  percentChange,
  type RankedRow,
} from '@bag-erp/shared';
import { ChartNoAxesColumn, Download, TriangleAlert } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { getFormatter, getLocale, getTranslations } from 'next-intl/server';
import { RankedBars, type RankedBar } from '@/components/charts/ranked-bars';
import { StatTile } from '@/components/charts/stat-tile';
import { TrendChart } from '@/components/charts/trend-chart';
import { AccessDenied } from '@/components/ui/access-denied';
import { Card, CardNotice } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table';
import { periodOf } from '@/features/reports/period';
import { PeriodFilter } from '@/features/reports/period-filter';
import { serverApi } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatMoney, formatNumber, formatWholeMoney } from '@/lib/format';
import { requireUser } from '@/lib/session';

const UUID = /^[0-9a-f-]{36}$/i;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('reports');
  return { title: t('salesTitle') };
}

/**
 * Sales for a period against the same number of days before it: the headline
 * figures, the days, and where the money came from (stores, payment, product,
 * category, seller), with what sits unsold and what sold below cost.
 */
export default async function SalesReportPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string; from?: string; to?: string; locationId?: string }>;
}) {
  const [t, format, locale, me, params] = await Promise.all([
    getTranslations(),
    getFormatter(),
    getLocale(),
    requireUser(),
    searchParams,
  ]);
  if (!hasPermission(me, PERMISSIONS.SALE_VIEW)) {
    return <AccessDenied />;
  }
  const period = periodOf(params);
  const locationId =
    params.locationId && UUID.test(params.locationId) ? params.locationId : undefined;
  const api = await serverApi();
  const [{ data: report }, { data: places }] = await Promise.all([
    api.GET('/api/v1/reports/sales', {
      params: { query: { from: period.from, to: period.to, locationId } },
    }),
    api.GET('/api/v1/locations'),
  ]);
  if (!report) {
    return <AccessDenied />;
  }
  const choices = (places?.locations ?? []).filter(
    (place) =>
      (place.type === 'STORE' || place.type === 'WAREHOUSE') &&
      hasPermission(me, PERMISSIONS.SALE_VIEW, place.id),
  );
  const money = (value: string) => formatMoney(value, locale);
  const whole = (value: string) => formatWholeMoney(value, locale);
  const day = (date: string) =>
    format.dateTime(new Date(`${date}T12:00:00+06:00`), { dateStyle: 'medium' });
  const f = report.figures;
  const p = report.previousFigures;
  const seesCost = f.profit !== undefined;
  const single = report.days.length === 1;
  const compareLabel = single
    ? t('reports.vsDayBefore')
    : t('reports.vsDaysBefore', { count: report.days.length });
  const change = percentChange(f.net, p.net);
  const average = f.count > 0 ? (Number(f.sales) / f.count).toFixed(2) : '0';
  const previousAverage = p.count > 0 ? (Number(p.sales) / p.count).toFixed(2) : '0';
  const exportQuery = new URLSearchParams({ from: period.from, to: period.to });
  if (locationId) exportQuery.set('locationId', locationId);
  const bars = (
    rows: RankedRow[],
    detail: (row: RankedRow) => string,
    href?: (row: RankedRow) => string,
  ): RankedBar[] =>
    rows.map((row) => ({
      key: row.id,
      name: row.name,
      detail: detail(row),
      value: Number(row.sales),
      display: whole(row.sales),
      href: href?.(row),
    }));
  const pieces = (row: RankedRow) =>
    t('reports.piecesAndSales', {
      pieces: formatNumber(row.units, locale),
      sales: formatNumber(row.count, locale),
    });
  const nothing = f.count === 0 && isZeroMoney(f.returns);

  return (
    <>
      <PageHeader
        title={t('reports.salesTitle')}
        subtitle={
          single
            ? day(report.from)
            : t('reports.periodOf', { from: day(report.from), to: day(report.to) })
        }
        actions={
          <a
            href={`/api/v1/reports/sales/export?${exportQuery.toString()}`}
            download
            className="inline-flex h-11 items-center justify-center md:h-9 gap-1.5 rounded-md bg-surface px-3 font-medium shadow-button transition-colors duration-150 ease-standard hover:bg-surface-hover"
          >
            <Download className="size-4" aria-hidden />
            {t('reports.export')}
          </a>
        }
      />
      <PeriodFilter
        path="/reports/sales"
        period={period}
        locations={choices.length > 0 ? choices : report.locations}
        locationId={locationId}
      />

      {nothing ? (
        <Card>
          <CardNotice icon={<ChartNoAxesColumn aria-hidden />} title={t('reports.noSales')}>
            {t('reports.noSalesBody')}
          </CardNotice>
        </Card>
      ) : (
        <div className="space-y-4">
          <Card className="px-4 py-3">
            <p>
              {change === null
                ? t('reports.summaryNoCompare', {
                    net: whole(f.net),
                    count: formatNumber(f.count, locale),
                  })
                : t('reports.summary', {
                    net: whole(f.net),
                    count: formatNumber(f.count, locale),
                    change: Math.abs(change),
                    direction: change >= 0 ? 'up' : 'down',
                  })}{' '}
              {seesCost && f.profit
                ? t('reports.summaryProfit', { profit: whole(f.profit) })
                : null}
            </p>
          </Card>

          <Card className="grid grid-cols-2 divide-border md:grid-cols-3 xl:grid-cols-6 xl:divide-x">
            <StatTile
              hero
              label={t('reports.net')}
              value={whole(f.net)}
              change={change}
              compareLabel={compareLabel}
              hint={t('reports.nothingBefore')}
            />
            {seesCost ? (
              <StatTile
                label={t('reports.profit')}
                value={f.profit ? whole(f.profit) : '—'}
                change={f.profit && p.profit ? percentChange(f.profit, p.profit) : null}
                compareLabel={compareLabel}
                hint={f.profit ? undefined : t('reports.profitUnknown')}
              />
            ) : null}
            <StatTile
              label={t('reports.count')}
              value={formatNumber(f.count, locale)}
              change={percentChange(String(f.count), String(p.count))}
              compareLabel={compareLabel}
            />
            <StatTile
              label={t('reports.average')}
              value={whole(average)}
              change={percentChange(average, previousAverage)}
              compareLabel={compareLabel}
            />
            <StatTile
              label={t('reports.returns')}
              value={whole(f.returns)}
              change={percentChange(f.returns, p.returns)}
              compareLabel={compareLabel}
              upIsGood={false}
            />
            <StatTile
              label={t('reports.discount')}
              value={whole(f.discount)}
              change={percentChange(f.discount, p.discount)}
              compareLabel={compareLabel}
              upIsGood={false}
            />
          </Card>

          {!single ? (
            <Card className="p-4">
              <TrendChart
                title={t('reports.byDay')}
                points={report.days.map((point) => ({
                  date: point.date,
                  value: point.sales,
                  previous: point.previous,
                }))}
                currentLabel={t('reports.thisPeriod')}
                previousLabel={t('reports.previousPeriod')}
              />
            </Card>
          ) : null}

          {seesCost && report.belowCost && report.belowCost.length > 0 ? (
            <Card className="overflow-hidden border-l-2 border-l-critical">
              <div className="flex items-start gap-3 p-4 pb-3">
                <TriangleAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
                <div>
                  <h2 className="text-sm font-semibold">
                    {t('reports.belowCostTitle', { count: report.belowCost.length })}
                  </h2>
                  <p className="mt-0.5 text-muted-foreground">{t('reports.belowCostBody')}</p>
                </div>
              </div>
              <Table>
                <TableHead>
                  <Th>{t('reports.sale')}</Th>
                  <Th>{t('pos.item')}</Th>
                  <Th className="text-right">{t('pos.quantity')}</Th>
                  <Th className="text-right">{t('reports.paidEach')}</Th>
                  <Th className="text-right">{t('reports.costEach')}</Th>
                  <Th className="text-right">{t('reports.loss')}</Th>
                </TableHead>
                <tbody>
                  {report.belowCost.map((row) => (
                    <Tr key={`${row.saleId}-${row.sku}`}>
                      <Td>
                        <Link
                          href={`/sales/${row.saleId}`}
                          lang="en"
                          className="whitespace-nowrap text-link tabular-nums hover:underline"
                        >
                          {row.number}
                        </Link>
                      </Td>
                      <Td>
                        {row.product}
                        <span
                          lang="en"
                          className="block text-xs text-muted-foreground tabular-nums"
                        >
                          {row.sku}
                        </span>
                      </Td>
                      <Td className="text-right tabular-nums">
                        {formatNumber(row.quantity, locale)}
                      </Td>
                      <Td className="text-right whitespace-nowrap tabular-nums">
                        {money(row.paidEach)}
                      </Td>
                      <Td className="text-right whitespace-nowrap tabular-nums">
                        {money(row.costEach)}
                      </Td>
                      <Td className="text-right font-medium whitespace-nowrap text-danger tabular-nums">
                        −{money(row.loss)}
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </Card>
          ) : null}

          <div className="grid items-start gap-4 lg:grid-cols-2">
            {report.locations.length > 1 ? (
              <Card className="p-4">
                <h2 className="mb-3 text-sm font-semibold">{t('reports.byLocation')}</h2>
                <RankedBars
                  label={t('reports.byLocation')}
                  empty={t('reports.none')}
                  rows={bars(report.byLocation, (row) =>
                    seesCost && row.profit
                      ? t('reports.salesAndProfit', {
                          sales: formatNumber(row.count, locale),
                          profit: whole(row.profit),
                        })
                      : pieces(row),
                  )}
                />
              </Card>
            ) : null}
            <Card className="p-4">
              <h2 className="mb-3 text-sm font-semibold">{t('reports.byMethod')}</h2>
              <RankedBars
                label={t('reports.byMethod')}
                empty={t('reports.none')}
                rows={report.byMethod.map((row) => ({
                  key: row.method,
                  name: t(`pos.methods.${row.method}`),
                  value: Number(row.amount),
                  display: whole(row.amount),
                }))}
              />
            </Card>
            <Card className="p-4">
              <h2 className="mb-3 text-sm font-semibold">{t('reports.topProducts')}</h2>
              <RankedBars
                label={t('reports.topProducts')}
                empty={t('reports.none')}
                rows={bars(report.topProducts, pieces, (row) => `/products/${row.id}`)}
              />
            </Card>
            <Card className="p-4">
              <h2 className="mb-3 text-sm font-semibold">{t('reports.byCategory')}</h2>
              <RankedBars
                label={t('reports.byCategory')}
                empty={t('reports.none')}
                rows={bars(report.byCategory, pieces)}
              />
            </Card>
            <Card className="p-4">
              <h2 className="mb-3 text-sm font-semibold">{t('reports.bySeller')}</h2>
              <RankedBars
                label={t('reports.bySeller')}
                empty={t('reports.none')}
                rows={bars(report.bySeller, (row) =>
                  t('reports.salesCount', { count: formatNumber(row.count, locale) }),
                )}
              />
            </Card>
            <Card className="overflow-hidden">
              <div className="p-4 pb-3">
                <h2 className="text-sm font-semibold">{t('reports.slowTitle')}</h2>
                <p className="mt-0.5 text-muted-foreground">{t('reports.slowBody')}</p>
              </div>
              {report.slowProducts.length === 0 ? (
                <p className="border-t border-border px-4 py-6 text-center text-muted-foreground">
                  {t('reports.none')}
                </p>
              ) : (
                <Table>
                  <TableHead>
                    <Th>{t('pos.item')}</Th>
                    <Th className="text-right">{t('reports.onHand')}</Th>
                    <Th className="text-right">{t('reports.sold')}</Th>
                  </TableHead>
                  <tbody>
                    {report.slowProducts.map((row) => (
                      <Tr key={row.id}>
                        <Td>
                          <Link href={`/products/${row.id}`} className="hover:underline">
                            {row.name}
                          </Link>
                          <span
                            lang="en"
                            className="block text-xs text-muted-foreground tabular-nums"
                          >
                            {row.code}
                          </span>
                        </Td>
                        <Td className="text-right tabular-nums">
                          {formatNumber(row.onHand, locale)}
                        </Td>
                        <Td
                          className={cn(
                            'text-right tabular-nums',
                            row.units === 0 && 'text-muted-foreground',
                          )}
                        >
                          {row.units === 0 ? t('reports.notSold') : formatNumber(row.units, locale)}
                        </Td>
                      </Tr>
                    ))}
                  </tbody>
                </Table>
              )}
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
