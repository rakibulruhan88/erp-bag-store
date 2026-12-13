import { hasPermission, PERMISSIONS, type StockReport } from '@bag-erp/shared';
import { Boxes } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { getFormatter, getLocale, getTranslations } from 'next-intl/server';
import { RankedBars } from '@/components/charts/ranked-bars';
import { StatTile } from '@/components/charts/stat-tile';
import { TrendChart } from '@/components/charts/trend-chart';
import { AccessDenied } from '@/components/ui/access-denied';
import { Card, CardNotice } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table';
import { periodOf } from '@/features/reports/period';
import { PeriodFilter } from '@/features/reports/period-filter';
import { serverApi } from '@/lib/api';
import { formatNumber, formatWholeMoney } from '@/lib/format';
import { requireUser } from '@/lib/session';

const UUID = /^[0-9a-f-]{36}$/i;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('reports');
  return { title: t('stockTitle') };
}

/**
 * Stock on hand at each location and what it is worth, what came in and went
 * out in the period and why, transfers, and what has dropped to its low level.
 */
export default async function StockReportPage({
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
  if (!hasPermission(me, PERMISSIONS.STOCK_VIEW)) {
    return <AccessDenied />;
  }
  const period = periodOf(params);
  const locationId =
    params.locationId && UUID.test(params.locationId) ? params.locationId : undefined;
  const api = await serverApi();
  const [{ data: report }, { data: places }] = await Promise.all([
    api.GET('/api/v1/reports/stock', {
      params: { query: { from: period.from, to: period.to, locationId } },
    }),
    api.GET('/api/v1/locations'),
  ]);
  if (!report) {
    return <AccessDenied />;
  }
  const choices = (places?.locations ?? []).filter(
    (place) => place.type !== 'HEAD_OFFICE' && hasPermission(me, PERMISSIONS.STOCK_VIEW, place.id),
  );
  const whole = (value: string) => formatWholeMoney(value, locale);
  const count = (value: number) => formatNumber(value, locale);
  const day = (date: string) =>
    format.dateTime(new Date(`${date}T12:00:00+06:00`), { dateStyle: 'medium' });
  const seesCost = report.byLocation.some((row) => row.costValue !== undefined);
  const units = report.byLocation.reduce((sum, row) => sum + row.units, 0);
  const cost = report.byLocation.reduce((sum, row) => sum + Number(row.costValue ?? 0), 0);
  const retail = report.byLocation.reduce((sum, row) => sum + Number(row.retailValue), 0);
  const moved = report.movements.reduce((sum, row) => sum + row.in + row.out, 0);
  const kindName = (kind: StockReport['movements'][number]['kind']) => t(`stock.kinds.${kind}`);

  return (
    <>
      <PageHeader
        title={t('reports.stockTitle')}
        subtitle={
          report.days.length === 1
            ? day(report.from)
            : t('reports.periodOf', { from: day(report.from), to: day(report.to) })
        }
      />
      <PeriodFilter
        path="/reports/stock"
        period={period}
        locations={choices.length > 0 ? choices : report.locations}
        locationId={locationId}
      />
      <div className="space-y-4">
        <Card className="grid grid-cols-2 divide-border md:grid-cols-4 md:divide-x">
          <StatTile
            hero
            label={t('reports.onHandNow')}
            value={count(units)}
            hint={t('reports.pieces')}
          />
          {seesCost ? (
            <StatTile label={t('reports.atCost')} value={whole(cost.toFixed(2))} />
          ) : null}
          <StatTile label={t('reports.atRetail')} value={whole(retail.toFixed(2))} />
          <StatTile
            label={t('reports.lowStock')}
            value={count(report.lowStockCount)}
            hint={t('reports.lowStockHint')}
          />
        </Card>

        {moved === 0 ? (
          <Card>
            <CardNotice icon={<Boxes aria-hidden />} title={t('reports.noMoves')}>
              {t('reports.noMovesBody')}
            </CardNotice>
          </Card>
        ) : (
          <>
            {report.days.length > 1 ? (
              <Card className="p-4">
                <TrendChart
                  title={t('reports.outByDay')}
                  unit="count"
                  points={report.days.map((point) => ({
                    date: point.date,
                    value: String(point.out),
                    previous: String(point.in),
                  }))}
                  currentLabel={t('reports.piecesOut')}
                  previousLabel={t('reports.piecesIn')}
                />
              </Card>
            ) : null}
            <div className="grid items-start gap-4 lg:grid-cols-2">
              <Card className="p-4">
                <h2 className="mb-3 text-sm font-semibold">{t('reports.cameIn')}</h2>
                <RankedBars
                  label={t('reports.cameIn')}
                  empty={t('reports.none')}
                  rows={report.movements
                    .filter((row) => row.in > 0)
                    .sort((a, b) => b.in - a.in)
                    .map((row) => ({
                      key: row.kind,
                      name: kindName(row.kind),
                      value: row.in,
                      display: count(row.in),
                    }))}
                />
              </Card>
              <Card className="p-4">
                <h2 className="mb-3 text-sm font-semibold">{t('reports.wentOut')}</h2>
                <RankedBars
                  label={t('reports.wentOut')}
                  empty={t('reports.none')}
                  rows={report.movements
                    .filter((row) => row.out > 0)
                    .sort((a, b) => b.out - a.out)
                    .map((row) => ({
                      key: row.kind,
                      name: kindName(row.kind),
                      value: row.out,
                      display: count(row.out),
                    }))}
                />
              </Card>
            </div>
          </>
        )}

        <div className="grid items-start gap-4 lg:grid-cols-2">
          <Card className="p-4">
            <h2 className="mb-3 text-sm font-semibold">{t('reports.byLocationValue')}</h2>
            <RankedBars
              label={t('reports.byLocationValue')}
              empty={t('reports.none')}
              rows={[...report.byLocation]
                .sort(
                  (a, b) =>
                    Number(b.costValue ?? b.retailValue) - Number(a.costValue ?? a.retailValue),
                )
                .map((row) => ({
                  key: row.location.id,
                  name: row.location.name,
                  detail: t('reports.piecesCount', { count: count(row.units) }),
                  value: Number(row.costValue ?? row.retailValue),
                  display: whole(row.costValue ?? row.retailValue),
                }))}
            />
            <p className="mt-3 text-xs text-muted-foreground">
              {seesCost ? t('reports.valuedAtCost') : t('reports.valuedAtRetail')}
            </p>
          </Card>
          <Card className="p-4">
            <h2 className="mb-3 text-sm font-semibold">{t('reports.transfersTitle')}</h2>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
              <Fact term={t('reports.transfersSent')}>
                {count(report.transfers.sent)}
                <span className="block text-xs text-muted-foreground">
                  {t('reports.piecesCount', { count: count(report.transfers.sentUnits) })}
                </span>
              </Fact>
              <Fact term={t('reports.transfersReceived')}>{count(report.transfers.received)}</Fact>
              <Fact term={t('reports.transfersOnWay')}>
                {count(report.transfers.inTransit)}
                <span className="block text-xs text-muted-foreground">
                  {t('reports.piecesCount', { count: count(report.transfers.inTransitUnits) })}
                </span>
              </Fact>
              <Fact term={t('reports.transfersShort')}>{count(report.transfers.short)}</Fact>
            </dl>
            <Link href="/transfers" className="mt-4 inline-block text-link hover:underline">
              {t('reports.openTransfers')}
            </Link>
          </Card>
        </div>

        <Card className="overflow-hidden">
          <div className="p-4 pb-3">
            <h2 className="text-sm font-semibold">{t('reports.lowStock')}</h2>
            <p className="mt-0.5 text-muted-foreground">{t('reports.lowStockBody')}</p>
          </div>
          {report.lowStock.length === 0 ? (
            <p className="border-t border-border px-4 py-6 text-center text-muted-foreground">
              {t('reports.noLowStock')}
            </p>
          ) : (
            <Table>
              <TableHead>
                <Th>{t('pos.item')}</Th>
                <Th>{t('reports.location')}</Th>
                <Th className="text-right">{t('reports.onHand')}</Th>
                <Th className="text-right">{t('reports.lowLevel')}</Th>
              </TableHead>
              <tbody>
                {report.lowStock.map((row) => (
                  <Tr key={`${row.variantId}-${row.location.id}`}>
                    <Td>
                      <Link href={`/products/${row.productId}`} className="hover:underline">
                        {row.name}
                      </Link>
                      <span lang="en" className="block text-xs text-muted-foreground tabular-nums">
                        {row.sku}
                      </span>
                    </Td>
                    <Td>{row.location.name}</Td>
                    <Td className="text-right font-medium text-danger tabular-nums">
                      {count(row.onHand)}
                    </Td>
                    <Td className="text-right text-muted-foreground tabular-nums">
                      {count(row.reorderLevel)}
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      </div>
    </>
  );
}

function Fact({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{term}</dt>
      <dd className="text-lg font-semibold tabular-nums">{children}</dd>
    </div>
  );
}
