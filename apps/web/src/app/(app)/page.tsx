import {
  addDays,
  hasPermission,
  isZeroMoney,
  percentChange,
  PERMISSIONS,
  shopToday,
} from '@bag-erp/shared';
import { ChartNoAxesColumn, ChevronRight, KeyRound } from 'lucide-react';
import Link from 'next/link';
import { getFormatter, getLocale, getTranslations } from 'next-intl/server';
import { RankedBars } from '@/components/charts/ranked-bars';
import { StatTile } from '@/components/charts/stat-tile';
import { TrendChart } from '@/components/charts/trend-chart';
import { ButtonLink } from '@/components/ui/button-link';
import { formatNumber, formatWholeMoney } from '@/lib/format';
import { Card, CardNotice } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { serverApi } from '@/lib/api';
import { requireUser } from '@/lib/session';

export default async function DashboardPage() {
  const [t, format, locale, me, api] = await Promise.all([
    getTranslations(),
    getFormatter(),
    getLocale(),
    requireUser(),
    serverApi(),
  ]);
  const seesSales = hasPermission(me, PERMISSIONS.SALE_VIEW);
  const seesCost = hasPermission(me, PERMISSIONS.COST_VIEW);
  const seesCustomers = hasPermission(me, PERMISSIONS.CUSTOMER_VIEW);
  const today = shopToday();
  const [todayReport, monthReport, owed, stockValue] = await Promise.all([
    seesSales
      ? api.GET('/api/v1/reports/sales', { params: { query: { from: today, to: today } } })
      : Promise.resolve(null),
    seesSales
      ? api.GET('/api/v1/reports/sales', {
          params: { query: { from: addDays(today, -29), to: today } },
        })
      : Promise.resolve(null),
    seesCustomers
      ? api.GET('/api/v1/customers', { params: { query: { filter: 'owing', pageSize: 1 } } })
      : Promise.resolve(null),
    seesCost && hasPermission(me, PERMISSIONS.STOCK_VIEW)
      ? api.GET('/api/v1/inventory/value', { params: { query: {} } })
      : Promise.resolve(null),
  ]);
  const day = todayReport?.data;
  const month = monthReport?.data;
  const whole = (value: string) => formatWholeMoney(value, locale);
  const approves = hasPermission(me, PERMISSIONS.STOCK_APPROVE);
  // Managers who can give discounts approve bigger ones at the counter with a PIN.
  const approvesAtCounter =
    hasPermission(me, PERMISSIONS.DISCOUNT_GIVE) && hasPermission(me, PERMISSIONS.STOCK_APPROVE);
  const [adjustments, pin] = await Promise.all([
    approves
      ? api.GET('/api/v1/inventory/adjustments', {
          params: { query: { status: 'PENDING', pageSize: 50 } },
        })
      : Promise.resolve(null),
    approvesAtCounter ? api.GET('/api/v1/me/approval-pin') : Promise.resolve(null),
  ]);
  // Waiting on this person: requested by someone else, at a place they approve for.
  const waiting = (adjustments?.data?.items ?? []).filter(
    (row) =>
      row.requestedBy?.id !== me.id &&
      hasPermission(me, PERMISSIONS.STOCK_APPROVE, row.location.id),
  );
  const pinMissing = pin?.data?.isSet === false;

  return (
    <>
      <PageHeader
        title={t('dashboard.title')}
        subtitle={format.dateTime(new Date(), { dateStyle: 'full' })}
      />
      <div className="space-y-4">
        {day && month ? (
          <Card className="grid grid-cols-2 *:border-border *:even:border-l md:grid-cols-4 md:*:not-first:border-l max-md:*:nth-3:border-t max-md:*:nth-4:border-t">
            <StatTile
              hero
              label={t('dashboard.salesToday')}
              value={whole(day.figures.net)}
              change={percentChange(day.figures.net, day.previousFigures.net)}
              compareLabel={t('dashboard.vsYesterday')}
              hint={t('dashboard.nothingYesterday')}
            />
            {day.figures.profit !== undefined ? (
              <StatTile
                label={t('dashboard.profitToday')}
                value={day.figures.profit ? whole(day.figures.profit) : '—'}
                change={
                  day.figures.profit && day.previousFigures.profit
                    ? percentChange(day.figures.profit, day.previousFigures.profit)
                    : null
                }
                compareLabel={t('dashboard.vsYesterday')}
                hint={
                  day.figures.profit
                    ? isZeroMoney(day.previousFigures.net)
                      ? t('dashboard.nothingYesterday')
                      : undefined
                    : t('reports.profitUnknown')
                }
              />
            ) : (
              <StatTile
                label={t('dashboard.salesCountToday')}
                value={formatNumber(day.figures.count, locale)}
                change={percentChange(String(day.figures.count), String(day.previousFigures.count))}
                compareLabel={t('dashboard.vsYesterday')}
              />
            )}
            {owed?.data ? (
              <StatTile
                label={t('dashboard.customersOwe')}
                value={whole(owed.data.owedTotal)}
                hint={t('dashboard.customersOweHint')}
              />
            ) : null}
            {stockValue?.data ? (
              <StatTile
                label={t('dashboard.stockAtCost')}
                value={whole(stockValue.data.totals.costValue)}
                hint={t('dashboard.stockAtRetail', {
                  amount: whole(stockValue.data.totals.retailValue),
                })}
              />
            ) : (
              <StatTile
                label={t('dashboard.month')}
                value={whole(month.figures.net)}
                change={percentChange(month.figures.net, month.previousFigures.net)}
                compareLabel={t('dashboard.vsMonthBefore')}
              />
            )}
          </Card>
        ) : null}
        {waiting.length > 0 ? (
          <Card className="overflow-hidden">
            <h2 className="p-4 pb-3 text-sm font-semibold">
              {t('dashboard.waitingTitle', { count: waiting.length })}
            </h2>
            <ul className="divide-y divide-border border-t border-border">
              {waiting.map((row) => (
                <li key={row.id}>
                  <Link
                    href={`/inventory/adjustments/${row.id}`}
                    className="flex items-center gap-3 px-4 py-2.5 transition-colors duration-150 ease-standard hover:bg-surface-muted"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="font-medium whitespace-nowrap tabular-nums">
                        {row.number}
                      </span>{' '}
                      <span>{t(`adjustments.reasons.${row.reason}`)}</span>
                      <span className="block text-xs text-muted-foreground">
                        {row.location.name}, {row.requestedBy?.fullName ?? '—'},{' '}
                        {format.dateTime(new Date(row.requestedAt), {
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        })}
                      </span>
                    </span>
                    <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
        {pinMissing ? (
          <Card className="flex flex-wrap items-center gap-3 p-4">
            <KeyRound className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <p className="min-w-52 flex-1">{t('dashboard.pinMissing')}</p>
            <Link href="/account/security" className="font-medium text-link hover:underline">
              {t('dashboard.setPin')}
            </Link>
          </Card>
        ) : null}
        {day && month ? (
          <div className="grid items-start gap-4 lg:grid-cols-main-aside">
            <Card className="min-w-0 p-4">
              <TrendChart
                title={t('dashboard.trendTitle')}
                points={month.days.map((point) => ({
                  date: point.date,
                  value: point.sales,
                  previous: point.previous,
                }))}
                currentLabel={t('dashboard.last30')}
                previousLabel={t('dashboard.before30')}
              />
            </Card>
            <div className="min-w-0 space-y-4">
              {day.locations.length > 1 && day.byLocation.length > 0 ? (
                <Card className="p-4">
                  <h2 className="mb-3 text-sm font-semibold">{t('dashboard.todayByLocation')}</h2>
                  <RankedBars
                    label={t('dashboard.todayByLocation')}
                    empty={t('dashboard.noSalesToday')}
                    rows={day.byLocation.map((row) => ({
                      key: row.id,
                      name: row.name,
                      detail: t('reports.salesCount', { count: formatNumber(row.count, locale) }),
                      value: Number(row.sales),
                      display: whole(row.sales),
                    }))}
                  />
                </Card>
              ) : null}
              <Card className="p-4">
                <h2 className="mb-3 text-sm font-semibold">{t('dashboard.topThisMonth')}</h2>
                <RankedBars
                  label={t('dashboard.topThisMonth')}
                  empty={t('reports.none')}
                  rows={month.topProducts.slice(0, 5).map((row) => ({
                    key: row.id,
                    name: row.name,
                    detail: t('reports.piecesAndSales', {
                      pieces: formatNumber(row.units, locale),
                      sales: formatNumber(row.count, locale),
                    }),
                    value: Number(row.sales),
                    display: whole(row.sales),
                    href: `/products/${row.id}`,
                  }))}
                />
                <ButtonLink href="/reports/sales" size="sm" className="mt-4 w-full">
                  {t('dashboard.openReport')}
                </ButtonLink>
              </Card>
            </div>
          </div>
        ) : (
          <CardNotice icon={<ChartNoAxesColumn aria-hidden />} title={t('dashboard.emptyTitle')}>
            {t('dashboard.emptyBody')}
          </CardNotice>
        )}
      </div>
    </>
  );
}
