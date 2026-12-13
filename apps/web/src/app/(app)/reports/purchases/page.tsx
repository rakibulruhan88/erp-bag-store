import { hasGlobalPermission, isZeroMoney, PERMISSIONS, percentChange } from '@bag-erp/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { getFormatter, getLocale, getTranslations } from 'next-intl/server';
import { StatTile } from '@/components/charts/stat-tile';
import { TrendChart } from '@/components/charts/trend-chart';
import { AccessDenied } from '@/components/ui/access-denied';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table';
import { periodOf } from '@/features/reports/period';
import { PeriodFilter } from '@/features/reports/period-filter';
import { serverApi } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatWholeMoney } from '@/lib/format';
import { requireUser } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('reports');
  return { title: t('purchasesTitle') };
}

/**
 * Buying for a period against the period before: bills received, goods sent
 * back, payments made; and what is owed to each supplier now, and overdue.
 */
export default async function PurchaseReportPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string; from?: string; to?: string }>;
}) {
  const [t, format, locale, me, params] = await Promise.all([
    getTranslations(),
    getFormatter(),
    getLocale(),
    requireUser(),
    searchParams,
  ]);
  if (
    !hasGlobalPermission(me, PERMISSIONS.PURCHASE_VIEW) ||
    !hasGlobalPermission(me, PERMISSIONS.COST_VIEW)
  ) {
    return <AccessDenied />;
  }
  const period = periodOf(params);
  const api = await serverApi();
  const { data: report } = await api.GET('/api/v1/reports/purchases', {
    params: { query: { from: period.from, to: period.to } },
  });
  if (!report) {
    return <AccessDenied />;
  }
  const whole = (value: string) => formatWholeMoney(value, locale);
  const day = (date: string) =>
    format.dateTime(new Date(`${date}T12:00:00+06:00`), { dateStyle: 'medium' });
  const f = report.figures;
  const p = report.previousFigures;
  const single = report.days.length === 1;
  const compareLabel = single
    ? t('reports.vsDayBefore')
    : t('reports.vsDaysBefore', { count: report.days.length });

  return (
    <>
      <PageHeader
        title={t('reports.purchasesTitle')}
        subtitle={
          single
            ? day(report.from)
            : t('reports.periodOf', { from: day(report.from), to: day(report.to) })
        }
      />
      <PeriodFilter path="/reports/purchases" period={period} locations={[]} />
      <div className="space-y-4">
        <Card className="grid grid-cols-2 divide-border md:grid-cols-5 md:divide-x">
          <StatTile
            hero
            label={t('reports.received')}
            value={whole(f.received)}
            change={percentChange(f.received, p.received)}
            compareLabel={compareLabel}
            upIsGood={false}
            hint={t('reports.bills', { count: f.receiptCount })}
          />
          <StatTile
            label={t('reports.paidOut')}
            value={whole(f.paid)}
            change={percentChange(f.paid, p.paid)}
            compareLabel={compareLabel}
          />
          <StatTile label={t('reports.returnedToSuppliers')} value={whole(f.returned)} />
          <StatTile
            label={t('reports.owedNow')}
            value={whole(report.owed)}
            hint={t('reports.allSuppliers')}
          />
          <StatTile
            label={t('reports.overdueNow')}
            value={whole(report.overdue)}
            hint={isZeroMoney(report.overdue) ? t('reports.nothingOverdue') : t('reports.payFirst')}
          />
        </Card>

        {!single ? (
          <Card className="p-4">
            <TrendChart
              title={t('reports.receivedByDay')}
              points={report.days.map((point) => ({
                date: point.date,
                value: point.received,
                previous: point.previous,
              }))}
              currentLabel={t('reports.thisPeriod')}
              previousLabel={t('reports.previousPeriod')}
            />
          </Card>
        ) : null}

        <Card className="overflow-hidden">
          <h2 className="p-4 pb-3 text-sm font-semibold">{t('reports.bySupplier')}</h2>
          {report.bySupplier.length === 0 ? (
            <p className="border-t border-border px-4 py-6 text-center text-muted-foreground">
              {t('reports.none')}
            </p>
          ) : (
            <Table>
              <TableHead>
                <Th>{t('reports.supplier')}</Th>
                <Th className="text-right">{t('reports.received')}</Th>
                <Th className="text-right">{t('reports.returnedToSuppliers')}</Th>
                <Th className="text-right">{t('reports.paidOut')}</Th>
                <Th className="text-right">{t('reports.owedNow')}</Th>
                <Th className="text-right">{t('reports.overdueNow')}</Th>
              </TableHead>
              <tbody>
                {report.bySupplier.map((row) => (
                  <Tr key={row.id}>
                    <Td>
                      <Link
                        href={`/purchases/suppliers/${row.id}`}
                        className="font-medium hover:underline"
                      >
                        {row.name}
                      </Link>
                      <span lang="en" className="block text-xs text-muted-foreground tabular-nums">
                        {row.code}
                      </span>
                    </Td>
                    {[row.received, row.returned, row.paid].map((value, index) => (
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
                    <Td className="text-right font-medium whitespace-nowrap tabular-nums">
                      {whole(row.owed)}
                    </Td>
                    <Td
                      className={cn(
                        'text-right whitespace-nowrap tabular-nums',
                        isZeroMoney(row.overdue)
                          ? 'text-muted-foreground'
                          : 'font-medium text-danger',
                      )}
                    >
                      {isZeroMoney(row.overdue) ? '—' : whole(row.overdue)}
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
