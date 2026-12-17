import {
  AGING_BUCKETS,
  compareMoney,
  creditLeft,
  hasGlobalPermission,
  hasPermission,
  isZeroMoney,
  locationsWithPermission,
  PERMISSIONS,
  subtractMoney,
} from '@bag-erp/shared';
import { ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getFormatter, getLocale, getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { ButtonLink } from '@/components/ui/button-link';
import { Card } from '@/components/ui/card';
import { Pagination } from '@/components/ui/pagination';
import { StatusBadge } from '@/components/ui/status-badge';
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table';
import { CustomerFormButton } from '@/features/customers/customer-form-dialog';
import { MergeButton } from '@/features/customers/merge-dialog';
import { TakePaymentButton } from '@/features/customers/payment-dialog';
import { RemindButton } from '@/features/customers/remind-dialog';
import { VoidPaymentButton } from '@/features/customers/void-payment-button';
import { serverApi } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatMoney } from '@/lib/format';
import { requireUser } from '@/lib/session';
import { PrintPaymentButton } from '@/features/customers/payment-receipt';

const UUID = /^[0-9a-f-]{36}$/i;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('customers');
  return { title: t('title') };
}

export default async function CustomerPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const [t, format, locale, me, { id }, query] = await Promise.all([
    getTranslations(),
    getFormatter(),
    getLocale(),
    requireUser(),
    params,
    searchParams,
  ]);
  if (!hasPermission(me, PERMISSIONS.CUSTOMER_VIEW)) {
    return <AccessDenied />;
  }
  if (!UUID.test(id)) {
    notFound();
  }
  const page = Math.max(1, Number.parseInt(query.page ?? '1', 10) || 1);
  const api = await serverApi();
  const seesSales = hasPermission(me, PERMISSIONS.SALE_VIEW);
  const [{ data: customer }, { data: ledger }, { data: context }, sales, { data: profile }] =
    await Promise.all([
      api.GET('/api/v1/customers/{id}', { params: { path: { id } } }),
      api.GET('/api/v1/customers/{id}/ledger', {
        params: { path: { id }, query: { page, pageSize: 25 } },
      }),
      api.GET('/api/v1/customers/context'),
      seesSales
        ? api.GET('/api/v1/sales', { params: { query: { customerId: id, pageSize: 5 } } })
        : Promise.resolve(null),
      api.GET('/api/v1/settings/business'),
    ]);
  const business = profile ?? { name: '', phone: '', address: '' };
  if (!customer) {
    notFound();
  }
  const money = (value: string) => formatMoney(value, locale);
  const when = (iso: string) => format.dateTime(new Date(iso), { dateStyle: 'medium' });
  const owes = !isZeroMoney(customer.balance);
  const purchases = sales?.data?.items ?? [];
  const voidsPayments = hasPermission(me, PERMISSIONS.CUSTOMER_PAYMENT_VOID);
  const limit = customer.creditLimit;
  const over = limit !== null && compareMoney(customer.balance, limit) > 0;
  const left = creditLeft(customer.balance, limit);
  const used =
    limit === null || isZeroMoney(limit)
      ? 1
      : Math.min(1, Math.max(0, Number(customer.balance) / Number(limit)));
  const merges =
    locationsWithPermission(me, PERMISSIONS.CUSTOMER_MERGE) === 'all' &&
    customer.isActive &&
    customer.mergedInto === null;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
        <ButtonLink
          href="/customers"
          variant="ghost"
          size="icon"
          className="-ml-1.5"
          aria-label={t('customers.title')}
        >
          <ArrowLeft aria-hidden />
        </ButtonLink>
        <h1 className="text-2xl font-semibold">{customer.name}</h1>
        <span lang="en" className="whitespace-nowrap text-muted-foreground tabular-nums">
          {customer.code}
        </span>
        {customer.kind === 'WHOLESALE' ? (
          <StatusBadge tone="info">{t('customers.kinds.WHOLESALE')}</StatusBadge>
        ) : null}
        {customer.isActive ? null : (
          <StatusBadge tone="neutral">{t('common.inactive')}</StatusBadge>
        )}
        <span className="ml-auto flex flex-wrap items-center gap-2 max-md:w-full max-md:*:grow">
          {merges ? <MergeButton customerId={customer.id} name={customer.name} /> : null}
          {hasPermission(me, PERMISSIONS.CUSTOMER_MANAGE) ? (
            <CustomerFormButton
              customer={customer}
              maySetCreditLimit={hasPermission(me, PERMISSIONS.CREDIT_LIMIT)}
            />
          ) : null}
          {owes && hasPermission(me, PERMISSIONS.CUSTOMER_COLLECT) ? (
            <RemindButton
              customerId={customer.id}
              name={customer.name}
              phone={customer.phone}
              mayEdit={hasGlobalPermission(me, PERMISSIONS.SMS_MANAGE)}
            />
          ) : null}
          {owes && hasPermission(me, PERMISSIONS.CUSTOMER_COLLECT) ? (
            <TakePaymentButton
              customerId={customer.id}
              name={customer.name}
              owed={customer.balance}
              stores={context?.collectAt ?? []}
              business={business}
            />
          ) : null}
        </span>
      </div>

      {customer.mergedInto ? (
        <Card className="mb-4 flex flex-wrap items-center justify-between gap-3 border-l-2 border-l-info p-4">
          <p>
            {t('customers.mergedInto', {
              code: customer.mergedInto.code,
              name: customer.mergedInto.name,
            })}
          </p>
          <ButtonLink href={`/customers/${customer.mergedInto.id}`} size="sm">
            {t('customers.openMerged', { code: customer.mergedInto.code })}
          </ButtonLink>
        </Card>
      ) : null}
      <div className="grid items-start gap-4 lg:grid-cols-main-aside">
        <div className="min-w-0 space-y-4">
          <Card className="overflow-hidden">
            <h2 className="p-4 pb-3 text-sm font-semibold">{t('customers.ledgerTitle')}</h2>
            {!ledger || ledger.items.length === 0 ? (
              <p className="border-t border-border px-4 py-8 text-center text-muted-foreground">
                {t('customers.ledgerEmpty')}
              </p>
            ) : (
              <Table>
                <TableHead>
                  <Th>{t('customers.date')}</Th>
                  <Th>{t('customers.entry')}</Th>
                  <Th className="text-right">{t('customers.amount')}</Th>
                  <Th className="text-right">{t('customers.balanceAfter')}</Th>
                </TableHead>
                <tbody>
                  {ledger.items.map((entry) => (
                    <Tr key={entry.id}>
                      <Td className="whitespace-nowrap text-muted-foreground tabular-nums">
                        {when(entry.at)}
                      </Td>
                      <Td>
                        {t(`customers.entryKinds.${entry.kind}`)}
                        {entry.sale ? (
                          seesSales ? (
                            <Link
                              href={`/sales/${entry.sale.id}`}
                              lang="en"
                              className="ml-2 whitespace-nowrap text-link tabular-nums hover:underline"
                            >
                              {entry.sale.number}
                            </Link>
                          ) : (
                            <span lang="en" className="ml-2 whitespace-nowrap tabular-nums">
                              {entry.sale.number}
                            </span>
                          )
                        ) : null}
                        {entry.payment ? (
                          <span className="ml-2 whitespace-nowrap text-muted-foreground">
                            <span lang="en" className="tabular-nums">
                              {entry.payment.number}
                            </span>{' '}
                            {t(`pos.methods.${entry.payment.method}`)}
                          </span>
                        ) : null}
                        {entry.kind === 'PAYMENT' && entry.payment?.voided ? (
                          <span className="ml-2">
                            <StatusBadge tone="neutral">{t('customers.voidedTag')}</StatusBadge>
                          </span>
                        ) : null}
                        {entry.return ? (
                          <Link
                            href={`/sale-returns/${entry.return.id}`}
                            lang="en"
                            className="ml-2 whitespace-nowrap text-link tabular-nums hover:underline"
                          >
                            {entry.return.number}
                          </Link>
                        ) : null}
                        {entry.other ? (
                          <Link
                            href={`/customers/${entry.other.id}`}
                            className="ml-2 whitespace-nowrap text-link hover:underline"
                          >
                            {t('customers.mergedWith', { code: entry.other.code })}
                          </Link>
                        ) : null}
                        <span className="block text-xs text-muted-foreground">
                          {[entry.location?.name, entry.by?.fullName].filter(Boolean).join(', ')}
                        </span>
                      </Td>
                      <Td
                        className={cn(
                          'text-right whitespace-nowrap tabular-nums',
                          entry.amount.startsWith('-') && 'text-success',
                        )}
                      >
                        {entry.amount.startsWith('-')
                          ? `−${money(entry.amount.slice(1))}`
                          : money(entry.amount)}
                      </Td>
                      <Td className="text-right font-medium whitespace-nowrap tabular-nums">
                        {money(entry.balanceAfter)}
                        {entry.kind === 'PAYMENT' && entry.payment && !entry.payment.voided ? (
                          <span className="block">
                            <PrintPaymentButton
                              paymentId={entry.payment.id}
                              business={business}
                              compact
                            />
                          </span>
                        ) : null}
                        {voidsPayments &&
                        entry.kind === 'PAYMENT' &&
                        entry.payment &&
                        !entry.payment.voided ? (
                          <span className="block">
                            <VoidPaymentButton
                              paymentId={entry.payment.id}
                              number={entry.payment.number}
                              amount={money(entry.amount.replace('-', ''))}
                            />
                          </span>
                        ) : null}
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            )}
            {ledger ? (
              <Pagination meta={ledger.meta} path={`/customers/${id}`} params={{}} />
            ) : null}
          </Card>

          {seesSales ? (
            <Card className="overflow-hidden">
              <h2 className="p-4 pb-3 text-sm font-semibold">{t('customers.recentPurchases')}</h2>
              {purchases.length === 0 ? (
                <p className="border-t border-border px-4 py-8 text-center text-muted-foreground">
                  {t('customers.noPurchases')}
                </p>
              ) : (
                <ul className="divide-y divide-border border-t border-border">
                  {purchases.map((sale) => (
                    <li key={sale.id} className="flex items-center gap-3 px-4 py-2.5">
                      <div className="min-w-0 flex-1">
                        <Link
                          href={`/sales/${sale.id}`}
                          lang="en"
                          className="font-medium whitespace-nowrap tabular-nums hover:underline"
                        >
                          {sale.number}
                        </Link>
                        <p className="truncate text-xs text-muted-foreground">
                          {when(sale.createdAt)}, {sale.location.name}
                          {sale.firstItem ? `, ${sale.firstItem}` : ''}
                        </p>
                      </div>
                      {sale.methods.includes('CREDIT') ? (
                        <StatusBadge tone="warning">{t('pos.methods.CREDIT')}</StatusBadge>
                      ) : null}
                      {sale.status === 'VOIDED' ? (
                        <StatusBadge tone="neutral">{t('salesList.voided')}</StatusBadge>
                      ) : null}
                      <span className="whitespace-nowrap tabular-nums">{money(sale.total)}</span>
                    </li>
                  ))}
                </ul>
              )}
              {(sales?.data?.meta.totalItems ?? 0) > purchases.length ? (
                <Link
                  href={`/sales?customerId=${customer.id}`}
                  className="block border-t border-border px-4 py-2.5 text-link hover:underline"
                >
                  {t('customers.allPurchases')}
                </Link>
              ) : null}
            </Card>
          ) : null}
        </div>

        <div className="min-w-0 space-y-4">
          <Card className="space-y-3 p-4">
            <div>
              <p className="text-muted-foreground">{t('customers.owesNow')}</p>
              <p
                className={cn(
                  'text-2xl font-semibold tabular-nums',
                  !owes && 'text-muted-foreground',
                )}
              >
                {owes ? money(customer.balance) : t('customers.nothingOwed')}
              </p>
            </div>
            {limit !== null ? (
              <div className="space-y-1.5">
                <div
                  className="h-1.5 overflow-hidden rounded-full bg-surface-muted"
                  role="meter"
                  aria-valuemin={0}
                  aria-valuemax={Number(limit)}
                  aria-valuenow={Math.min(Number(customer.balance), Number(limit))}
                  aria-label={t('customers.creditLimit')}
                >
                  <div
                    className={cn('h-full rounded-full', over ? 'bg-danger' : 'bg-foreground')}
                    style={{ width: `${used * 100}%` }}
                  />
                </div>
                <p className="flex justify-between gap-2 text-xs tabular-nums">
                  <span className="text-muted-foreground">
                    {t('customers.limitOf', { amount: money(limit) })}
                  </span>
                  {over ? (
                    <span className="font-medium text-danger">
                      {t('customers.overBy', {
                        amount: money(subtractMoney(customer.balance, limit)),
                      })}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">
                      {t('customers.leftToGive', { amount: money(left ?? '0') })}
                    </span>
                  )}
                </p>
              </div>
            ) : null}
            {owes ? (
              <div className="border-t border-border pt-3">
                <h3 className="mb-2 text-xs text-muted-foreground">{t('customers.agingTitle')}</h3>
                <dl className="space-y-1">
                  {AGING_BUCKETS.map((bucket) => (
                    <div key={bucket} className="flex justify-between gap-3">
                      <dt>{t(`customers.aging.${bucket}`)}</dt>
                      <dd
                        className={cn(
                          'tabular-nums',
                          isZeroMoney(customer.aging.buckets[bucket]) && 'text-muted-foreground',
                        )}
                      >
                        {money(customer.aging.buckets[bucket])}
                      </dd>
                    </div>
                  ))}
                </dl>
                {customer.creditDays !== null && !isZeroMoney(customer.aging.overdue) ? (
                  <p className="mt-2 text-control font-medium text-danger">
                    {t('customers.overdueAmount', {
                      amount: money(customer.aging.overdue),
                      days: customer.creditDays,
                    })}
                  </p>
                ) : null}
              </div>
            ) : null}
            <dl className="grid grid-cols-2 gap-3 border-t border-border pt-3">
              <div>
                <dt className="text-xs text-muted-foreground">{t('customers.purchases')}</dt>
                <dd className="tabular-nums">{money(customer.purchases.total)}</dd>
                <dd className="text-xs text-muted-foreground">
                  {t('customers.purchasesCount', { count: customer.purchases.count })}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">{t('customers.paidTotal')}</dt>
                <dd className="tabular-nums">{money(customer.paidTotal)}</dd>
              </div>
            </dl>
          </Card>
          <Card className="p-4">
            <h2 className="mb-3 text-sm font-semibold">{t('customers.detailsTitle')}</h2>
            <dl className="space-y-2.5">
              <Fact term={t('customers.phone')}>
                <a
                  href={`tel:${customer.phone}`}
                  lang="en"
                  className="text-link tabular-nums hover:underline"
                >
                  {customer.phone}
                </a>
              </Fact>
              <Fact term={t('customers.address')}>{customer.address ?? '—'}</Fact>
              <Fact term={t('customers.kind')}>{t(`customers.kinds.${customer.kind}`)}</Fact>
              {customer.creditDays !== null ? (
                <Fact term={t('customers.creditDays')}>
                  {t('customers.daysCount', { count: customer.creditDays })}
                </Fact>
              ) : null}
              {customer.note ? <Fact term={t('customers.note')}>{customer.note}</Fact> : null}
            </dl>
            <p className="mt-3 border-t border-border pt-3 text-xs text-muted-foreground">
              {t('customers.since', { date: when(customer.createdAt) })}
              {customer.createdBy ? `, ${customer.createdBy.fullName}` : ''}
            </p>
          </Card>
        </div>
      </div>
    </>
  );
}

function Fact({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{term}</dt>
      <dd>{children}</dd>
    </div>
  );
}
