import {
  addDays,
  hasPermission,
  isZeroMoney,
  percentChange,
  PERMISSIONS,
  shopToday,
} from '@bag-erp/shared';
import { ChartNoAxesColumn, ChevronRight } from 'lucide-react';
import { getFormatter, getLocale, getTranslations } from 'next-intl/server';
import { TrendChart } from '@/components/charts/trend-chart';
import { formatNumber, formatWholeMoney } from '@/lib/format';
import { DaySlip } from '@/components/day-slip';
import { Ledger, LedgerRow } from '@/components/ledger';
import { CardNotice } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { serverApi } from '@/lib/api';
import { getBranding } from '@/lib/branding';
import { requireUser } from '@/lib/session';

/** A change to write under a figure, when there is something to compare with. */
const against = (value: number | null, label: string) => (value === null ? null : { value, label });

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
  const shop = (await getBranding()).name || t('app.name');
  const change = day ? percentChange(day.figures.net, day.previousFigures.net) : null;
  const pinMissing = pin?.data?.isSet === false;

  return (
    <>
      <PageHeader
        title={t('dashboard.title')}
        subtitle={day ? undefined : format.dateTime(new Date(), { dateStyle: 'full' })}
      />
      <div className={day ? 'grid items-start gap-6 lg:grid-cols-dashboard lg:gap-10' : undefined}>
        {day ? (
          <div className="contents space-y-6 lg:block">
            <DaySlip
              shop={shop}
              date={format.dateTime(new Date(), { dateStyle: 'full' })}
              lines={day.byLocation.map((row) => ({
                id: row.id,
                name: row.name,
                detail: t('reports.salesCount', { count: formatNumber(row.count, locale) }),
                amount: whole(row.sales),
              }))}
              empty={t('dashboard.noSalesToday')}
              extras={[
                ...(isZeroMoney(day.figures.returns)
                  ? []
                  : [{ label: t('dashboard.returned'), amount: `−${whole(day.figures.returns)}` }]),
                ...(isZeroMoney(day.figures.credit)
                  ? []
                  : [{ label: t('dashboard.onCredit'), amount: whole(day.figures.credit) }]),
              ]}
              totalLabel={t('dashboard.salesToday')}
              total={whole(day.figures.net)}
              note={
                change === null
                  ? t('dashboard.nothingYesterday')
                  : `${change > 0 ? '+' : change < 0 ? '−' : ''}${formatNumber(Math.abs(change), locale)}% ${t('dashboard.vsYesterday')}`
              }
            />
            {month ? (
              <div className="order-last pt-2 lg:pt-4">
                <Ledger title={t('dashboard.topThisMonth')}>
                  {month.topProducts.length === 0 ? (
                    <LedgerRow name={t('reports.none')} />
                  ) : (
                    month.topProducts.slice(0, 5).map((row) => (
                      <LedgerRow
                        key={row.id}
                        href={`/products/${row.id}`}
                        name={row.name}
                        note={t('reports.piecesAndSales', {
                          pieces: formatNumber(row.units, locale),
                          sales: formatNumber(row.count, locale),
                        })}
                        figure={whole(row.sales)}
                      />
                    ))
                  )}
                </Ledger>
              </div>
            ) : null}
          </div>
        ) : null}
        <div className="min-w-0 space-y-8">
          {waiting.length > 0 || pinMissing ? (
            <Ledger title={t('dashboard.needsYou')}>
              {waiting.map((row) => (
                <LedgerRow
                  key={row.id}
                  href={`/inventory/adjustments/${row.id}`}
                  name={
                    <>
                      <span className="font-medium whitespace-nowrap tabular-nums">
                        {row.number}
                      </span>{' '}
                      {t(`adjustments.reasons.${row.reason}`)}
                    </>
                  }
                  note={`${row.location.name}, ${row.requestedBy?.fullName ?? '—'}, ${format.dateTime(new Date(row.requestedAt), { dateStyle: 'medium', timeStyle: 'short' })}`}
                  figure={<ChevronRight className="size-4.5 text-muted-foreground" aria-hidden />}
                />
              ))}
              {pinMissing ? (
                <LedgerRow
                  href="/account/security"
                  name={t('dashboard.setPin')}
                  note={t('dashboard.pinMissing')}
                  figure={<ChevronRight className="size-4.5 text-muted-foreground" aria-hidden />}
                />
              ) : null}
            </Ledger>
          ) : null}
          {day && month ? (
            <Ledger title={t('dashboard.book')}>
              <LedgerRow
                href="/reports/sales"
                name={t('dashboard.month')}
                note={t('dashboard.nothingBefore')}
                change={against(
                  percentChange(month.figures.net, month.previousFigures.net),
                  t('dashboard.vsMonthBefore'),
                )}
                figure={whole(month.figures.net)}
              />
              {day.figures.profit !== undefined ? (
                <LedgerRow
                  href="/reports/sales"
                  name={t('dashboard.profitToday')}
                  note={
                    day.figures.profit
                      ? t('dashboard.nothingYesterday')
                      : t('reports.profitUnknown')
                  }
                  change={against(
                    day.figures.profit && day.previousFigures.profit
                      ? percentChange(day.figures.profit, day.previousFigures.profit)
                      : null,
                    t('dashboard.vsYesterday'),
                  )}
                  figure={day.figures.profit ? whole(day.figures.profit) : '—'}
                />
              ) : null}
              {owed?.data ? (
                <LedgerRow
                  href="/customers?filter=owing"
                  name={t('dashboard.customersOwe')}
                  note={t('dashboard.customersOweHint')}
                  figure={whole(owed.data.owedTotal)}
                />
              ) : null}
              {stockValue?.data ? (
                <LedgerRow
                  href="/inventory/value"
                  name={t('dashboard.stockAtCost')}
                  note={t('dashboard.stockAtRetail', {
                    amount: whole(stockValue.data.totals.retailValue),
                  })}
                  figure={whole(stockValue.data.totals.costValue)}
                />
              ) : null}
            </Ledger>
          ) : null}
          {month ? (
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
          ) : (
            <CardNotice icon={<ChartNoAxesColumn aria-hidden />} title={t('dashboard.emptyTitle')}>
              {t('dashboard.emptyBody')}
            </CardNotice>
          )}
        </div>
      </div>
    </>
  );
}
