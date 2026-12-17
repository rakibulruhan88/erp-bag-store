import { compareMoney, customerQuerySchema, hasPermission, PERMISSIONS } from '@bag-erp/shared';
import { Contact, Search } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { getFormatter, getLocale, getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { Button } from '@/components/ui/button';
import { Card, CardNotice } from '@/components/ui/card';
import { FilterForm } from '@/components/ui/filter-form';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { Pagination } from '@/components/ui/pagination';
import { StatusBadge } from '@/components/ui/status-badge';
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table';
import { CustomerFormButton } from '@/features/customers/customer-form-dialog';
import { serverApi } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatMoney } from '@/lib/format';
import { requireUser } from '@/lib/session';

const FILTERS = ['all', 'owing', 'wholesale', 'inactive'] as const;
const filterOf = (value: string | undefined) => FILTERS.find((filter) => filter === value) ?? 'all';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('customers');
  return { title: t('title') };
}

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; search?: string; filter?: string }>;
}) {
  const [t, format, locale, me, params] = await Promise.all([
    getTranslations(),
    getFormatter(),
    getLocale(),
    requireUser(),
    searchParams,
  ]);
  if (!hasPermission(me, PERMISSIONS.CUSTOMER_VIEW)) {
    return <AccessDenied />;
  }
  // "Wholesale" is a tab here; for the API it is a kind, not a filter.
  const filter = filterOf(params.filter);
  const query = customerQuerySchema.safeParse({
    page: params.page,
    search: params.search?.trim() || undefined,
  });
  const { page, search } = query.success ? query.data : { page: 1, search: undefined };
  const api = await serverApi();
  const { data } = await api.GET('/api/v1/customers', {
    params: {
      query: {
        page,
        search,
        filter: filter === 'wholesale' ? 'all' : filter,
        kind: filter === 'wholesale' ? 'WHOLESALE' : undefined,
      },
    },
  });
  const rows = data?.items ?? [];
  const money = (value: string) => formatMoney(value, locale);
  const hrefFor = (option: (typeof FILTERS)[number]) => {
    const next = new URLSearchParams();
    if (option !== 'all') next.set('filter', option);
    if (search) next.set('search', search);
    const text = next.toString();
    return text ? `/customers?${text}` : '/customers';
  };

  return (
    <>
      <PageHeader
        title={t('customers.title')}
        subtitle={t('customers.subtitle')}
        actions={
          hasPermission(me, PERMISSIONS.CUSTOMER_MANAGE) ? (
            <CustomerFormButton
              mayGiveCredit={hasPermission(me, PERMISSIONS.CREDIT_GIVE)}
              maySetCreditLimit={hasPermission(me, PERMISSIONS.CREDIT_LIMIT)}
            />
          ) : null
        }
      />

      {data && data.owedTotal !== '0.00' ? (
        <Card className="mb-4 flex flex-wrap items-baseline gap-x-3 gap-y-1 px-4 py-3">
          <span className="text-muted-foreground">{t('customers.owedTotal')}</span>
          <span className="text-lg font-semibold tabular-nums">{money(data.owedTotal)}</span>
          <span className="ml-auto flex gap-4">
            {filter !== 'owing' ? (
              <Link href={hrefFor('owing')} className="text-link hover:underline">
                {t('customers.filters.owing')}
              </Link>
            ) : null}
            <Link href="/customers/aging" className="text-link hover:underline">
              {t('customers.agingReport')}
            </Link>
          </span>
        </Card>
      ) : null}

      <Card className="overflow-hidden">
        <div className="border-b border-border">
          <nav aria-label={t('customers.title')} className="flex flex-wrap gap-x-1 px-2 pt-2">
            {FILTERS.map((option) => (
              <Link
                key={option}
                href={hrefFor(option)}
                aria-current={option === filter ? 'page' : undefined}
                className={cn(
                  'flex h-9 items-center border-b-2 px-3 font-medium whitespace-nowrap',
                  'transition-colors duration-150 ease-standard',
                  option === filter
                    ? 'border-foreground text-foreground'
                    : 'border-transparent text-muted-foreground hover:text-foreground',
                )}
              >
                {t(`customers.filters.${option}`)}
              </Link>
            ))}
          </nav>
        </div>
        <FilterForm action="/customers" className="p-3">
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
          <Button type="submit">{t('common.search')}</Button>
        </FilterForm>
        {rows.length === 0 ? (
          <div className="border-t border-border">
            <CardNotice
              flat
              icon={<Contact aria-hidden />}
              title={
                search
                  ? t('customers.noMatches')
                  : filter === 'owing'
                    ? t('customers.noneOwing')
                    : t('customers.noCustomers')
              }
              action={
                !search && filter === 'all' && hasPermission(me, PERMISSIONS.CUSTOMER_MANAGE) ? (
                  <CustomerFormButton
                    mayGiveCredit={hasPermission(me, PERMISSIONS.CREDIT_GIVE)}
                    maySetCreditLimit={hasPermission(me, PERMISSIONS.CREDIT_LIMIT)}
                  />
                ) : null
              }
            >
              {search
                ? t('customers.noMatchesBody')
                : filter === 'owing'
                  ? t('customers.noneOwingBody')
                  : t('customers.noCustomersBody')}
            </CardNotice>
          </div>
        ) : (
          <Table>
            <TableHead>
              <Th>{t('customers.customer')}</Th>
              <Th>{t('customers.phone')}</Th>
              <Th className="text-right">{t('customers.owes')}</Th>
              <Th>{t('customers.lastActivity')}</Th>
            </TableHead>
            <tbody>
              {rows.map((row) => (
                <Tr key={row.id} className="transition-colors duration-150 hover:bg-surface-muted">
                  <Td>
                    <Link href={`/customers/${row.id}`} className="font-medium hover:underline">
                      {row.name}
                    </Link>
                    <span className="flex items-center gap-2 text-xs text-muted-foreground">
                      <span lang="en" className="whitespace-nowrap tabular-nums">
                        {row.code}
                      </span>
                      {row.kind === 'WHOLESALE' ? (
                        <StatusBadge tone="info">{t('customers.kinds.WHOLESALE')}</StatusBadge>
                      ) : null}
                      {row.creditLimit !== null &&
                      compareMoney(row.balance, row.creditLimit) > 0 ? (
                        <StatusBadge tone="danger">{t('customers.overLimit')}</StatusBadge>
                      ) : null}
                      {row.isActive ? null : (
                        <StatusBadge tone="neutral">{t('common.inactive')}</StatusBadge>
                      )}
                    </span>
                  </Td>
                  <Td lang="en" className="whitespace-nowrap tabular-nums">
                    {row.phone}
                  </Td>
                  <Td
                    className={cn(
                      'text-right whitespace-nowrap tabular-nums',
                      row.balance !== '0.00' ? 'font-medium' : 'text-muted-foreground',
                    )}
                  >
                    {row.balance !== '0.00' ? money(row.balance) : '—'}
                  </Td>
                  <Td className="whitespace-nowrap text-muted-foreground tabular-nums">
                    {row.lastActivityAt
                      ? format.dateTime(new Date(row.lastActivityAt), { dateStyle: 'medium' })
                      : '—'}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
        {data ? (
          <Pagination
            meta={data.meta}
            path="/customers"
            params={{ search, filter: filter === 'all' ? undefined : filter }}
          />
        ) : null}
      </Card>
    </>
  );
}
