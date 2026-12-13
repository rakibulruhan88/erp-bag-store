import {
  addMoney,
  compareMoney,
  hasPermission,
  isZeroMoney,
  PERMISSIONS,
  subtractMoney,
} from '@bag-erp/shared';
import { Banknote, TriangleAlert } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { getFormatter, getLocale, getTranslations } from 'next-intl/server';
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
import { formatMoney, formatWholeMoney } from '@/lib/format';
import { requireUser } from '@/lib/session';

const UUID = /^[0-9a-f-]{36}$/i;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('reports');
  return { title: t('cashTitle') };
}

/**
 * The drawers, day by day: cash taken for sales and toward what customers
 * owe, cash paid back and moved in or out, what should have been there and
 * what was counted. Counts that did not match come first.
 */
export default async function CashReportPage({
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
    api.GET('/api/v1/reports/cash', {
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
  const totals = report.totals;
  const taken = (row: { cashSales: string; collected: string; refunded: string }) =>
    subtractMoney(addMoney(row.cashSales, row.collected), row.refunded);
  // Cash taken each day, all locations together, oldest first, for the chart.
  const perDay = new Map<string, string>();
  for (const row of report.days) {
    perDay.set(row.date, addMoney(perDay.get(row.date) ?? '0', taken(row)));
  }
  const points = [...perDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, value]) => ({ date, value }));
  const short = compareMoney(totals.difference, '0') < 0;

  return (
    <>
      <PageHeader
        title={t('reports.cashTitle')}
        subtitle={
          report.from === report.to
            ? day(report.from)
            : t('reports.periodOf', { from: day(report.from), to: day(report.to) })
        }
      />
      <PeriodFilter
        path="/reports/cash"
        period={period}
        locations={choices.length > 0 ? choices : report.locations}
        locationId={locationId}
      />
      {totals.shifts === 0 ? (
        <Card>
          <CardNotice icon={<Banknote aria-hidden />} title={t('reports.noShifts')}>
            {t('reports.noShiftsBody')}
          </CardNotice>
        </Card>
      ) : (
        <div className="space-y-4">
          <Card className="grid grid-cols-2 divide-border md:grid-cols-4 md:divide-x">
            <StatTile
              hero
              label={t('reports.cashTaken')}
              value={whole(taken(totals))}
              hint={t('reports.cashTakenHint')}
            />
            <StatTile
              label={t('reports.expectedInDrawers')}
              value={whole(totals.expected)}
              hint={t('reports.shiftsCount', { count: totals.shifts })}
            />
            <StatTile
              label={t('reports.counted')}
              value={whole(totals.counted)}
              hint={totals.open > 0 ? t('reports.stillOpen', { count: totals.open }) : undefined}
            />
            <div className="min-w-0 px-4 py-3.5">
              <p className="text-control text-muted-foreground">{t('reports.difference')}</p>
              <p
                className={cn(
                  'mt-1 text-xl font-semibold tracking-tight',
                  isZeroMoney(totals.difference) ? '' : short ? 'text-danger' : 'text-success',
                )}
              >
                {isZeroMoney(totals.difference)
                  ? whole('0')
                  : `${short ? '−' : '+'}${money(totals.difference.replace(/^-/, ''))}`}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {isZeroMoney(totals.difference)
                  ? t('reports.allMatched')
                  : short
                    ? t('reports.cashShort')
                    : t('reports.cashOver')}
              </p>
            </div>
          </Card>

          {report.mismatches.length > 0 ? (
            <Card className="overflow-hidden border-l-2 border-l-critical">
              <div className="flex items-start gap-3 p-4 pb-3">
                <TriangleAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
                <div>
                  <h2 className="text-sm font-semibold">
                    {t('reports.mismatchTitle', { count: report.mismatches.length })}
                  </h2>
                  <p className="mt-0.5 text-muted-foreground">{t('reports.mismatchBody')}</p>
                </div>
              </div>
              <Table>
                <TableHead>
                  <Th>{t('reports.shift')}</Th>
                  <Th>{t('reports.location')}</Th>
                  <Th className="text-right">{t('reports.expected')}</Th>
                  <Th className="text-right">{t('reports.counted')}</Th>
                  <Th className="text-right">{t('reports.difference')}</Th>
                </TableHead>
                <tbody>
                  {report.mismatches.map((row) => (
                    <Tr key={row.shiftId}>
                      <Td>
                        <span lang="en" className="font-medium whitespace-nowrap tabular-nums">
                          {row.number}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {row.openedBy},{' '}
                          {format.dateTime(new Date(row.closedAt), {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          })}
                        </span>
                      </Td>
                      <Td>{row.location.name}</Td>
                      <Td className="text-right whitespace-nowrap tabular-nums">
                        {money(row.expected)}
                      </Td>
                      <Td className="text-right whitespace-nowrap tabular-nums">
                        {money(row.counted)}
                      </Td>
                      <Td
                        className={cn(
                          'text-right font-medium whitespace-nowrap tabular-nums',
                          compareMoney(row.difference, '0') < 0 ? 'text-danger' : 'text-success',
                        )}
                      >
                        {compareMoney(row.difference, '0') > 0 ? '+' : ''}
                        {money(row.difference)}
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </Card>
          ) : null}

          {points.length > 1 ? (
            <Card className="p-4">
              <TrendChart
                title={t('reports.cashByDay')}
                points={points}
                currentLabel={t('reports.cashTaken')}
              />
            </Card>
          ) : null}

          <Card className="overflow-hidden">
            <h2 className="p-4 pb-3 text-sm font-semibold">{t('reports.drawersByDay')}</h2>
            <Table>
              <TableHead>
                <Th>{t('reports.dayAndPlace')}</Th>
                <Th className="text-right">{t('reports.opening')}</Th>
                <Th className="text-right">{t('reports.cashSales')}</Th>
                <Th className="text-right">{t('reports.collected')}</Th>
                <Th className="text-right">{t('reports.refunded')}</Th>
                <Th className="text-right">{t('reports.inOut')}</Th>
                <Th className="text-right">{t('reports.expected')}</Th>
                <Th className="text-right">{t('reports.difference')}</Th>
              </TableHead>
              <tbody>
                {report.days.map((row) => {
                  const net = subtractMoney(row.cashIn, row.cashOut);
                  return (
                    <Tr key={`${row.date}-${row.location.id}`}>
                      <Td>
                        <span className="whitespace-nowrap">{day(row.date)}</span>
                        <span className="block text-xs text-muted-foreground">
                          {row.location.name}
                          {row.open > 0 ? `, ${t('reports.stillOpen', { count: row.open })}` : ''}
                        </span>
                      </Td>
                      {[row.opening, row.cashSales, row.collected].map((value, index) => (
                        <Td
                          key={index}
                          className={cn(
                            'text-right whitespace-nowrap tabular-nums',
                            isZeroMoney(value) && 'text-muted-foreground',
                          )}
                        >
                          {isZeroMoney(value) ? '—' : whole(value)}
                        </Td>
                      ))}
                      <Td
                        className={cn(
                          'text-right whitespace-nowrap tabular-nums',
                          isZeroMoney(row.refunded) && 'text-muted-foreground',
                        )}
                      >
                        {isZeroMoney(row.refunded) ? '—' : `−${whole(row.refunded)}`}
                      </Td>
                      <Td
                        className={cn(
                          'text-right whitespace-nowrap tabular-nums',
                          isZeroMoney(net) && 'text-muted-foreground',
                        )}
                      >
                        {isZeroMoney(net)
                          ? '—'
                          : `${compareMoney(net, '0') > 0 ? '+' : ''}${whole(net)}`}
                      </Td>
                      <Td className="text-right font-medium whitespace-nowrap tabular-nums">
                        {whole(row.expected)}
                      </Td>
                      <Td
                        className={cn(
                          'text-right whitespace-nowrap tabular-nums',
                          isZeroMoney(row.difference)
                            ? 'text-muted-foreground'
                            : compareMoney(row.difference, '0') < 0
                              ? 'font-medium text-danger'
                              : 'font-medium text-success',
                        )}
                      >
                        {isZeroMoney(row.difference)
                          ? '—'
                          : `${compareMoney(row.difference, '0') > 0 ? '+' : ''}${money(row.difference)}`}
                      </Td>
                    </Tr>
                  );
                })}
              </tbody>
            </Table>
            <p className="border-t border-border px-4 py-3 text-xs text-muted-foreground">
              {t('reports.drawersNote')}{' '}
              <Link href="/sales/day" className="text-link hover:underline">
                {t('reports.openDay')}
              </Link>
            </p>
          </Card>
        </div>
      )}
    </>
  );
}
