import { hasPermission, PERMISSIONS, type DayFigures, type DaySummary } from '@bag-erp/shared';
import { AlertTriangle, ArrowLeft, CalendarDays } from 'lucide-react';
import type { Metadata } from 'next';
import { getFormatter, getLocale, getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { Button } from '@/components/ui/button';
import { ButtonLink } from '@/components/ui/button-link';
import { Card, CardNotice } from '@/components/ui/card';
import { FilterForm } from '@/components/ui/filter-form';
import { Input } from '@/components/ui/input';
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table';
import { serverApi } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatMoney, formatNumber } from '@/lib/format';
import { requireUser } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('salesList');
  return { title: t('dayTitle') };
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Today in the shop's own time zone. */
const today = () => new Date(Date.now() + 6 * 3_600_000).toISOString().slice(0, 10);

export default async function DayPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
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
  const date = params.date && DATE.test(params.date) ? params.date : today();
  const api = await serverApi();
  const { data } = await api.GET('/api/v1/sales/day', { params: { query: { date } } });
  const money = (value: string) => formatMoney(value, locale);
  const day: DaySummary | undefined = data;
  const labels = {
    sales: t('salesList.salesCount'),
    total: t('salesList.total'),
    discounts: t('salesList.discounts'),
    profit: t('salesList.profit'),
    profitUnknown: t('salesList.profitUnknown'),
    collected: t('salesList.collected'),
    returns: t('salesList.returns'),
    refunded: t('salesList.refunded'),
  };
  const methodsOf = (figures: DayFigures) =>
    figures.byMethod.map((entry) => ({
      label: t(`pos.methods.${entry.method}`),
      amount: money(entry.amount),
    }));
  const collectedOf = (figures: DayFigures) =>
    figures.collected.map((entry) => ({
      label: t(`pos.methods.${entry.method}`),
      amount: money(entry.amount),
    }));
  const refundedOf = (figures: DayFigures) =>
    figures.refunded.map((entry) => ({
      label: t(`pos.methods.${entry.method}`),
      amount: money(entry.amount),
    }));
  const quiet =
    !day ||
    day.stores.every(
      (store) =>
        store.count === 0 &&
        store.shifts.length === 0 &&
        store.collected.length === 0 &&
        store.returns.count === 0,
    );

  return (
    <>
      <div className="mb-5 flex flex-wrap items-end gap-x-3 gap-y-3">
        <ButtonLink
          href="/sales"
          variant="ghost"
          size="icon"
          className="-ml-1.5 self-center"
          aria-label={t('salesList.title')}
        >
          <ArrowLeft aria-hidden />
        </ButtonLink>
        <div className="mr-auto">
          <h1 className="text-2xl font-semibold">{t('salesList.dayTitle')}</h1>
          <p className="text-muted-foreground">{t('salesList.daySubtitle')}</p>
        </div>
        <FilterForm action="/sales/day">
          <label className="block space-y-1">
            <span className="block text-xs text-muted-foreground">{t('salesList.day')}</span>
            <Input type="date" name="date" defaultValue={date} className="w-40" />
          </label>
          <Button type="submit">{t('common.filter')}</Button>
        </FilterForm>
      </div>

      {quiet || !day ? (
        <CardNotice icon={<CalendarDays aria-hidden />} title={t('salesList.noDay')}>
          {format.dateTime(new Date(`${date}T12:00:00+06:00`), { dateStyle: 'full' })}
        </CardNotice>
      ) : (
        <div className="space-y-4">
          {day.stores.length > 1 ? (
            <Card className="p-4">
              <h2 className="mb-3 text-sm font-semibold">{t('salesList.allStoresTotal')}</h2>
              <Figures
                figures={day.totals}
                money={money}
                labels={labels}
                count={formatNumber(day.totals.count, locale)}
                methods={methodsOf(day.totals)}
                collected={collectedOf(day.totals)}
                refunded={refundedOf(day.totals)}
              />
            </Card>
          ) : null}
          {day.stores.map((store) => (
            <Card key={store.location.id} className="overflow-hidden">
              <div className="p-4">
                <h2 className="mb-3 text-sm font-semibold">{store.location.name}</h2>
                <Figures
                  figures={store}
                  money={money}
                  labels={labels}
                  count={formatNumber(store.count, locale)}
                  methods={methodsOf(store)}
                  collected={collectedOf(store)}
                  refunded={refundedOf(store)}
                />
              </div>
              {store.shifts.length > 0 ? (
                <Table>
                  <TableHead>
                    <Th>{t('salesList.shift')}</Th>
                    <Th>{t('salesList.opened')}</Th>
                    <Th className="text-right">{t('salesList.expected')}</Th>
                    <Th className="text-right">{t('salesList.counted')}</Th>
                    <Th className="text-right">{t('salesList.difference')}</Th>
                  </TableHead>
                  <tbody>
                    {store.shifts.map((shift) => {
                      const difference =
                        shift.difference === null ? null : Number(shift.difference);
                      return (
                        <Tr key={shift.id} className={cn(shift.flagged && 'bg-danger-subtle')}>
                          <Td className="whitespace-nowrap">
                            <span lang="en" className="font-medium tabular-nums">
                              {shift.number}
                            </span>
                            <span className="block text-xs text-muted-foreground">
                              {shift.openedBy?.fullName ?? '—'}
                            </span>
                          </Td>
                          <Td className="whitespace-nowrap tabular-nums">
                            {format.dateTime(new Date(shift.openedAt), { timeStyle: 'short' })}
                            <span className="block text-xs text-muted-foreground">
                              {shift.closedAt
                                ? `${t('salesList.closedAt')} ${format.dateTime(new Date(shift.closedAt), { timeStyle: 'short' })}`
                                : t('salesList.stillOpen')}
                            </span>
                          </Td>
                          <Td className="text-right whitespace-nowrap tabular-nums">
                            {money(shift.expectedCash)}
                          </Td>
                          <Td className="text-right whitespace-nowrap tabular-nums">
                            {shift.countedCash ? money(shift.countedCash) : '—'}
                          </Td>
                          <Td
                            className={cn(
                              'text-right whitespace-nowrap tabular-nums',
                              difference !== null && difference < 0 && 'font-medium text-danger',
                              difference !== null && difference > 0 && 'font-medium text-warning',
                            )}
                          >
                            {difference === null
                              ? '—'
                              : difference === 0
                                ? t('pos.balanced')
                                : `${difference < 0 ? '−' : '+'}${money(Math.abs(difference).toFixed(2))}`}
                            {shift.flagged && day.cashAlert ? (
                              <span className="mt-0.5 flex items-center justify-end gap-1 text-xs font-normal">
                                <AlertTriangle className="size-3.5" aria-hidden />
                                {t('salesList.flagged', { amount: money(day.cashAlert) })}
                              </span>
                            ) : null}
                          </Td>
                        </Tr>
                      );
                    })}
                  </tbody>
                </Table>
              ) : null}
            </Card>
          ))}
        </div>
      )}
    </>
  );
}

function Figures({
  figures,
  money,
  labels,
  count,
  methods,
  collected,
  refunded,
}: {
  figures: DayFigures;
  money: (value: string) => string;
  labels: {
    sales: string;
    total: string;
    discounts: string;
    profit: string;
    profitUnknown: string;
    collected: string;
    returns: string;
    refunded: string;
  };
  count: string;
  methods: Array<{ label: string; amount: string }>;
  collected: Array<{ label: string; amount: string }>;
  refunded: Array<{ label: string; amount: string }>;
}) {
  return (
    <>
      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat term={labels.total} value={money(figures.total)} big />
        <Stat term={labels.sales} value={count} />
        <Stat term={labels.discounts} value={money(figures.discount)} />
        {figures.profit !== undefined ? (
          <Stat
            term={labels.profit}
            value={figures.profit === null ? '—' : money(figures.profit)}
            note={figures.profit === null ? labels.profitUnknown : undefined}
          />
        ) : null}
      </dl>
      {methods.length > 0 ? (
        <p className="mt-4 flex flex-wrap gap-x-5 gap-y-1 border-t border-border pt-3 text-muted-foreground tabular-nums">
          {methods.map((method) => (
            <span key={method.label}>
              {method.label} <span className="font-medium text-foreground">{method.amount}</span>
            </span>
          ))}
        </p>
      ) : null}
      {collected.length > 0 ? (
        <p className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-muted-foreground tabular-nums">
          <span className="text-foreground">{labels.collected}</span>
          {collected.map((entry) => (
            <span key={entry.label}>
              {entry.label} <span className="font-medium text-foreground">{entry.amount}</span>
            </span>
          ))}
        </p>
      ) : null}
      {figures.returns.count > 0 ? (
        <p className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-muted-foreground tabular-nums">
          <span className="text-foreground">{labels.returns}</span>
          <span>
            {figures.returns.count}{' '}
            <span className="font-medium text-foreground">{money(figures.returns.value)}</span>
          </span>
          {figures.refunded.length > 0 ? (
            <span className="text-foreground">{labels.refunded}</span>
          ) : null}
          {refunded.map((entry) => (
            <span key={entry.label}>
              {entry.label} <span className="font-medium text-foreground">{entry.amount}</span>
            </span>
          ))}
        </p>
      ) : null}
    </>
  );
}

function Stat({
  term,
  value,
  note,
  big = false,
}: {
  term: string;
  value: string;
  note?: string;
  big?: boolean;
}) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{term}</dt>
      <dd
        className={cn(
          'tabular-nums',
          big ? 'text-2xl font-semibold tracking-tight' : 'text-lg font-medium',
        )}
      >
        {value}
      </dd>
      {note ? <dd className="text-xs text-muted-foreground">{note}</dd> : null}
    </div>
  );
}
