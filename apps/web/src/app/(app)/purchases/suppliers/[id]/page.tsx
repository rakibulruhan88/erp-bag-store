import { hasGlobalPermission, hasPermission, PERMISSIONS } from '@bag-erp/shared';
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
import { VoidPaymentButton } from '@/features/purchasing/payment-actions';
import { PaymentButton } from '@/features/purchasing/payment-dialog';
import { DocumentStatusBadge } from '@/features/purchasing/statuses';
import { SupplierFormButton } from '@/features/purchasing/supplier-form-dialog';
import { serverApi } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatMoney } from '@/lib/format';
import { requireUser } from '@/lib/session';

const UUID = /^[0-9a-f-]{36}$/i;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('purchasing');
  return { title: t('suppliersTitle') };
}

export default async function SupplierPage({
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
  if (!hasPermission(me, PERMISSIONS.PURCHASE_VIEW)) {
    return <AccessDenied />;
  }
  if (!UUID.test(id)) {
    notFound();
  }
  const page = Math.max(1, Number.parseInt(query.page ?? '1', 10) || 1);
  const api = await serverApi();
  const { data: supplier } = await api.GET('/api/v1/suppliers/{id}', { params: { path: { id } } });
  if (!supplier) {
    notFound();
  }
  const seesMoney = supplier.balance !== undefined;
  const [statement, payments] = seesMoney
    ? await Promise.all([
        api.GET('/api/v1/suppliers/{id}/statement', {
          params: { path: { id }, query: { page, pageSize: 25 } },
        }),
        api.GET('/api/v1/supplier-payments', {
          params: { query: { supplierId: id, pageSize: 10 } },
        }),
      ])
    : [null, null];
  const canPay = hasPermission(me, PERMISSIONS.SUPPLIER_PAY);
  const money = (value: string) => formatMoney(value, locale);
  const when = (iso: string) => format.dateTime(new Date(iso), { dateStyle: 'medium' });

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
        <ButtonLink
          href="/purchases/suppliers"
          variant="ghost"
          size="icon"
          className="-ml-1.5"
          aria-label={t('purchasing.suppliersTitle')}
        >
          <ArrowLeft aria-hidden />
        </ButtonLink>
        <h1 className="text-2xl font-semibold">{supplier.name}</h1>
        <span lang="en" className="tabular-nums text-muted-foreground">
          {supplier.code}
        </span>
        {supplier.isActive ? null : (
          <StatusBadge tone="neutral">{t('common.inactive')}</StatusBadge>
        )}
        <span className="ml-auto flex flex-wrap items-center gap-2 max-md:w-full max-md:*:grow">
          {hasGlobalPermission(me, PERMISSIONS.PURCHASE_ORDER) ? (
            <SupplierFormButton supplier={supplier} />
          ) : null}
          {canPay ? (
            <PaymentButton supplierId={supplier.id} owed={supplier.balance ?? null} />
          ) : null}
        </span>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-main-aside">
        <div className="min-w-0 space-y-4">
          {statement?.data ? (
            <Card className="overflow-hidden">
              <h2 className="p-4 pb-3 text-sm font-semibold">{t('purchasing.statementTitle')}</h2>
              {statement.data.items.length === 0 ? (
                <p className="border-t border-border px-4 py-8 text-center text-muted-foreground">
                  {t('purchasing.statementEmpty')}
                </p>
              ) : (
                <Table>
                  <TableHead>
                    <Th>{t('purchasing.date')}</Th>
                    <Th>{t('purchasing.entry')}</Th>
                    <Th className="text-right">{t('purchasing.amount')}</Th>
                    <Th className="text-right">{t('purchasing.balanceAfter')}</Th>
                  </TableHead>
                  <tbody>
                    {statement.data.items.map((entry) => (
                      <Tr key={entry.id}>
                        <Td className="whitespace-nowrap text-muted-foreground tabular-nums">
                          {when(entry.createdAt)}
                        </Td>
                        <Td>
                          {t(`purchasing.entryKinds.${entry.kind}`)}
                          {entry.document ? (
                            <Link
                              href={
                                entry.document.type === 'goods_receipt'
                                  ? `/purchases/receipts/${entry.document.id}`
                                  : `#payment-${entry.document.id}`
                              }
                              lang="en"
                              className="ml-2 tabular-nums whitespace-nowrap text-link hover:underline"
                            >
                              {entry.document.number}
                            </Link>
                          ) : null}
                          {entry.note && entry.kind !== 'OPENING' ? (
                            <span className="block text-xs text-muted-foreground">
                              {entry.note}
                            </span>
                          ) : null}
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
                        <Td className="text-right font-medium tabular-nums">
                          {money(entry.balance)}
                        </Td>
                      </Tr>
                    ))}
                  </tbody>
                </Table>
              )}
              <Pagination
                meta={statement.data.meta}
                path={`/purchases/suppliers/${id}`}
                params={{}}
              />
            </Card>
          ) : (
            <Card className="p-4 text-muted-foreground">{t('purchasing.moneyHidden')}</Card>
          )}

          {payments?.data && payments.data.items.length > 0 ? (
            <Card className="overflow-hidden">
              <h2 className="p-4 pb-3 text-sm font-semibold">{t('purchasing.paymentsTitle')}</h2>
              <Table>
                <TableHead>
                  <Th>{t('purchasing.payment')}</Th>
                  <Th>{t('purchasing.method')}</Th>
                  <Th className="text-right">{t('purchasing.amount')}</Th>
                  <Th>{t('purchasing.status')}</Th>
                  {canPay ? <Th /> : null}
                </TableHead>
                <tbody>
                  {payments.data.items.map((payment) => (
                    <Tr key={payment.id} id={`payment-${payment.id}`}>
                      <Td>
                        <span lang="en" className="tabular-nums font-medium whitespace-nowrap">
                          {payment.number}
                        </span>
                        <span className="block text-xs text-muted-foreground tabular-nums">
                          {format.dateTime(new Date(`${payment.paidOn}T00:00:00`), {
                            dateStyle: 'medium',
                          })}
                          {payment.reference ? ` · ${payment.reference}` : ''}
                        </span>
                        {payment.voidReason ? (
                          <span className="block text-xs text-muted-foreground">
                            {payment.voidReason}
                          </span>
                        ) : null}
                      </Td>
                      <Td>{t(`purchasing.methods.${payment.method}`)}</Td>
                      <Td className="text-right whitespace-nowrap tabular-nums">
                        {money(payment.amount)}
                      </Td>
                      <Td>
                        <DocumentStatusBadge status={payment.status} />
                      </Td>
                      {canPay ? (
                        <Td className="w-0 text-right">
                          {payment.status === 'POSTED' ? (
                            <VoidPaymentButton paymentId={payment.id} number={payment.number} />
                          ) : null}
                        </Td>
                      ) : null}
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </Card>
          ) : null}
        </div>

        <div className="min-w-0 space-y-4">
          {seesMoney ? (
            <Card className="space-y-3 p-4">
              <div>
                <p className="text-muted-foreground">{t('purchasing.owed')}</p>
                <p className="text-xl font-semibold tabular-nums">
                  {money(supplier.balance ?? '0')}
                </p>
              </div>
              <div>
                <p className="text-muted-foreground">{t('purchasing.overdue')}</p>
                <p
                  className={cn(
                    'font-medium tabular-nums',
                    supplier.overdue && supplier.overdue !== '0.00' && 'text-danger',
                  )}
                >
                  {money(supplier.overdue ?? '0')}
                </p>
              </div>
            </Card>
          ) : null}
          <Card className="p-4">
            <h2 className="mb-3 text-sm font-semibold">{t('purchasing.detailsTitle')}</h2>
            <dl className="space-y-2.5">
              <Fact term={t('purchasing.phone')}>{supplier.phone ?? '—'}</Fact>
              <Fact term={t('purchasing.address')}>{supplier.address ?? '—'}</Fact>
              <Fact term={t('purchasing.paymentTerms')}>
                {t('purchasing.termDays', { days: supplier.paymentTermDays })}
              </Fact>
              {supplier.note ? <Fact term={t('purchasing.note')}>{supplier.note}</Fact> : null}
            </dl>
          </Card>
          <Card className="space-y-2 p-4">
            <Link
              href={`/purchases/orders?supplierId=${supplier.id}`}
              className="block text-link hover:underline"
            >
              {t('purchasing.ordersOfSupplier')}
            </Link>
            <Link
              href={`/purchases/receipts?supplierId=${supplier.id}`}
              className="block text-link hover:underline"
            >
              {t('purchasing.receiptsOfSupplier')}
            </Link>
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
