import {
  AGING_BUCKETS,
  agingQuerySchema,
  compareMoney,
  hasPermission,
  isZeroMoney,
  PERMISSIONS,
} from '@bag-erp/shared';
import { CalendarClock, Search } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { Button } from '@/components/ui/button';
import { Card, CardNotice } from '@/components/ui/card';
import { FilterForm } from '@/components/ui/filter-form';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { Pagination } from '@/components/ui/pagination';
import { Select } from '@/components/ui/select';
import { StatusBadge } from '@/components/ui/status-badge';
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table';
import { serverApi } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatMoney, formatNumber } from '@/lib/format';
import { requireUser } from '@/lib/session';

const FILTERS = ['all', 'overdue', 'over_limit'] as const;
const KINDS = ['all', 'WHOLESALE', 'RETAIL'] as const;
const filterOf = (value: string | undefined) => FILTERS.find((item) => item === value) ?? 'all';
const kindOf = (value: string | undefined) => KINDS.find((item) => item === value) ?? 'all';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('aging');
  return { title: t('title') };
}

/**
 * Who owes what, and for how long: 0–30, 31–60, 61–90 and over 90 days.
 * Payments settle the oldest debts first, so the old columns show what has
 * truly been waiting.
 */
export default async function AgingPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; search?: string; filter?: string; kind?: string }>;
}) {
  const [t, locale, me, params] = await Promise.all([
    getTranslations(),
    getLocale(),
    requireUser(),
    searchParams,
  ]);
  if (!hasPermission(me, PERMISSIONS.CUSTOMER_VIEW)) {
    return <AccessDenied />;
  }
  const filter = filterOf(params.filter);
  const kind = kindOf(params.kind);
  const parsed = agingQuerySchema.safeParse({
    page: params.page,
    search: params.search?.trim() || undefined,
  });
  const { page, search } = parsed.success ? parsed.data : { page: 1, search: undefined };
  const api = await serverApi();
  const { data } = await api.GET('/api/v1/customers/aging', {
    params: { query: { page, search, filter, kind } },
  });
  const rows = data?.items ?? [];
  const money = (value: string) => formatMoney(value, locale);
  const hrefFor = (next: { filter?: string; kind?: string }) => {
    const query = new URLSearchParams();
    const nextFilter = next.filter ?? filter;
    const nextKind = next.kind ?? kind;
    if (nextFilter !== 'all') query.set('filter', nextFilter);
    if (nextKind !== 'all') query.set('kind', nextKind);
    if (search) query.set('search', search);
    const text = query.toString();
    return text ? `/customers/aging?${text}` : '/customers/aging';
  };
  const totals = data?.totals;

  return (
    <>
      <PageHeader title={t('aging.title')} subtitle={t('aging.subtitle')} />

      {totals && !isZeroMoney(totals.balance) ? (
        <Card className="mb-4 grid grid-cols-2 divide-border sm:grid-cols-3 lg:grid-cols-6 lg:divide-x">
          <Figure label={t('aging.totalOwed')} value={money(totals.balance)} strong />
          {AGING_BUCKETS.map((bucket) => (
            <Figure
              key={bucket}
              label={t(`customers.aging.${bucket}`)}
              value={money(totals[bucket])}
              tone={bucket === 'over90' && !isZeroMoney(totals.over90) ? 'danger' : undefined}
            />
          ))}
          <Figure
            label={t('aging.pastDue')}
            value={money(totals.overdue)}
            tone={isZeroMoney(totals.overdue) ? undefined : 'danger'}
          />
        </Card>
      ) : null}

      <Card className="overflow-hidden">
        <div className="border-b border-border">
          <nav aria-label={t('aging.title')} className="flex flex-wrap gap-x-1 px-2 pt-2">
            {FILTERS.map((option) => (
              <Link
                key={option}
                href={hrefFor({ filter: option })}
                aria-current={option === filter ? 'page' : undefined}
                className={cn(
                  'flex h-9 items-center border-b-2 px-3 font-medium whitespace-nowrap',
                  'transition-colors duration-150 ease-standard',
                  option === filter
                    ? 'border-foreground text-foreground'
                    : 'border-transparent text-muted-foreground hover:text-foreground',
                )}
              >
                {t(`aging.filters.${option}`)}
              </Link>
            ))}
          </nav>
        </div>
        <FilterForm action="/customers/aging" className="p-3">
          {filter !== 'all' ? <input type="hidden" name="filter" value={filter} /> : null}
          <div className="relative min-w-52 flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              type="search"
              name="search"
              defaultValue={search}
              placeholder={t('customers.search')}
              aria-label={t('common.search')}
              className="pl-8"
            />
          </div>
          <Select name="kind" defaultValue={kind} aria-label={t('customers.kind')} className="w-44">
            {KINDS.map((option) => (
              <option key={option} value={option}>
                {option === 'all' ? t('aging.allKinds') : t(`customers.kinds.${option}`)}
              </option>
            ))}
          </Select>
          <Button type="submit">{t('common.search')}</Button>
        </FilterForm>
        {rows.length === 0 ? (
          <div className="border-t border-border">
            <CardNotice
              flat
              icon={<CalendarClock aria-hidden />}
              title={
                search || filter !== 'all' || kind !== 'all'
                  ? t('aging.noMatches')
                  : t('aging.empty')
              }
            >
              {search || filter !== 'all' || kind !== 'all'
                ? t('aging.noMatchesBody')
                : t('aging.emptyBody')}
            </CardNotice>
          </div>
        ) : (
          <Table>
            <TableHead>
              <Th>{t('customers.customer')}</Th>
              <Th className="text-right">{t('customers.owes')}</Th>
              {AGING_BUCKETS.map((bucket) => (
                <Th key={bucket} className="text-right">
                  {t(`customers.aging.${bucket}`)}
                </Th>
              ))}
              <Th className="text-right">{t('aging.pastDue')}</Th>
            </TableHead>
            <tbody>
              {rows.map((row) => {
                const overLimit =
                  row.creditLimit !== null && compareMoney(row.balance, row.creditLimit) > 0;
                return (
                  <Tr
                    key={row.id}
                    className="transition-colors duration-150 hover:bg-surface-muted"
                  >
                    <Td>
                      <Link href={`/customers/${row.id}`} className="font-medium hover:underline">
                        {row.name}
                      </Link>
                      <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <span lang="en" className="whitespace-nowrap tabular-nums">
                          {row.code}
                        </span>
                        {row.kind === 'WHOLESALE' ? (
                          <StatusBadge tone="info">{t('customers.kinds.WHOLESALE')}</StatusBadge>
                        ) : null}
                        {overLimit ? (
                          <StatusBadge tone="danger">{t('customers.overLimit')}</StatusBadge>
                        ) : null}
                        {row.oldestDays !== null ? (
                          <span className="tabular-nums">
                            {row.oldestDays === 0
                              ? t('aging.oldestToday')
                              : t('aging.oldest', { days: formatNumber(row.oldestDays, locale) })}
                          </span>
                        ) : null}
                      </span>
                    </Td>
                    <Td className="text-right font-medium whitespace-nowrap tabular-nums">
                      {money(row.balance)}
                    </Td>
                    {AGING_BUCKETS.map((bucket) => (
                      <Td
                        key={bucket}
                        className={cn(
                          'text-right whitespace-nowrap tabular-nums',
                          isZeroMoney(row.buckets[bucket])
                            ? 'text-muted-foreground'
                            : bucket === 'over90' && 'font-medium text-danger',
                        )}
                      >
                        {isZeroMoney(row.buckets[bucket]) ? '—' : money(row.buckets[bucket])}
                      </Td>
                    ))}
                    <Td
                      className={cn(
                        'text-right whitespace-nowrap tabular-nums',
                        isZeroMoney(row.overdue)
                          ? 'text-muted-foreground'
                          : 'font-medium text-danger',
                      )}
                    >
                      {row.creditDays === null
                        ? t('aging.noDays')
                        : isZeroMoney(row.overdue)
                          ? '—'
                          : money(row.overdue)}
                    </Td>
                  </Tr>
                );
              })}
            </tbody>
          </Table>
        )}
        {data ? (
          <Pagination
            meta={data.meta}
            path="/customers/aging"
            params={{
              search,
              filter: filter === 'all' ? undefined : filter,
              kind: kind === 'all' ? undefined : kind,
            }}
          />
        ) : null}
      </Card>
    </>
  );
}

function Figure({
  label,
  value,
  strong = false,
  tone,
}: {
  label: string;
  value: string;
  strong?: boolean;
  tone?: 'danger';
}) {
  return (
    <div className="px-4 py-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p
        className={cn(
          'mt-0.5 whitespace-nowrap tabular-nums',
          strong ? 'text-lg font-semibold' : 'font-medium',
          tone === 'danger' && 'text-danger',
        )}
      >
        {value}
      </p>
    </div>
  );
}
