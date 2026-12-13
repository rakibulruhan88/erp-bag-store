import { compareMoney, hasPermission, PERMISSIONS, type SaleReturn } from '@bag-erp/shared';
import { ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getFormatter, getLocale, getTranslations } from 'next-intl/server';
import { ButtonLink } from '@/components/ui/button-link';
import { Card } from '@/components/ui/card';
import { StatusBadge } from '@/components/ui/status-badge';
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table';
import { serverApi } from '@/lib/api';
import { formatMoney, formatNumber } from '@/lib/format';
import { requireUser } from '@/lib/session';

const UUID = /^[0-9a-f-]{36}$/i;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('salesList');
  return { title: t('returnsTitle') };
}

export default async function SaleReturnPage({ params }: { params: Promise<{ id: string }> }) {
  const [t, format, locale, me, { id }] = await Promise.all([
    getTranslations(),
    getFormatter(),
    getLocale(),
    requireUser(),
    params,
  ]);
  if (!UUID.test(id)) {
    notFound();
  }
  const api = await serverApi();
  const { data } = await api.GET('/api/v1/sale-returns/{id}', { params: { path: { id } } });
  if (!data) {
    notFound();
  }
  const back: SaleReturn = data;
  const money = (value: string) => formatMoney(value, locale);
  const slipLeft = compareMoney(back.exchangeLeft, '0') > 0;
  const sells = hasPermission(me, PERMISSIONS.SALE_CREATE);

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
        <ButtonLink
          href={`/sales/${back.sale.id}`}
          variant="ghost"
          size="icon"
          className="-ml-1.5"
          aria-label={t('returns.backToSale')}
        >
          <ArrowLeft aria-hidden />
        </ButtonLink>
        <h1 className="text-xl font-semibold tracking-tight tabular-nums">
          {t('returns.returnTitle', { number: back.number })}
        </h1>
        {back.late ? <StatusBadge tone="warning">{t('returns.late')}</StatusBadge> : null}
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-main-aside">
        <Card className="min-w-0 overflow-hidden">
          <Table>
            <TableHead>
              <Th>{t('returns.item')}</Th>
              <Th className="text-right">{t('returns.bringBack')}</Th>
              <Th className="text-right">{t('returns.worth')}</Th>
            </TableHead>
            <tbody>
              {back.lines.map((line) => (
                <Tr key={line.saleLineId}>
                  <Td>
                    {line.productName}
                    <span className="block text-xs text-muted-foreground">
                      {line.variantLabel || t('stock.single')}{' '}
                      <span lang="en" className="whitespace-nowrap tabular-nums">
                        {line.sku}
                      </span>
                    </span>
                  </Td>
                  <Td className="text-right tabular-nums">{formatNumber(line.quantity, locale)}</Td>
                  <Td className="text-right whitespace-nowrap tabular-nums">{money(line.value)}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
          <dl className="space-y-1.5 border-t border-border p-4 tabular-nums">
            {compareMoney(back.toAccount, '0') > 0 ? (
              <Line term={t('returns.toAccount')} value={money(back.toAccount)} />
            ) : null}
            {back.refund ? (
              <Line
                term={`${t('returns.refund')} (${t(`pos.methods.${back.refund.method}`)})`}
                value={money(back.refund.amount)}
              />
            ) : null}
            {compareMoney(back.exchange, '0') > 0 ? (
              <Line term={t('returns.exchange')} value={money(back.exchange)} />
            ) : null}
            <div className="flex items-baseline justify-between border-t border-border pt-2">
              <dt className="font-medium">{t('returns.goodsWorth')}</dt>
              <dd className="text-xl font-semibold">{money(back.value)}</dd>
            </div>
          </dl>
        </Card>
        <div className="min-w-0 space-y-4">
          {compareMoney(back.exchange, '0') > 0 ? (
            <Card className="space-y-3 p-4">
              <h2 className="text-sm font-semibold">{t('returns.exchange')}</h2>
              <div>
                <p className="text-xs text-muted-foreground">
                  {slipLeft ? t('returns.leftToSpend') : t('returns.slipUsed')}
                </p>
                <p className="text-2xl font-semibold tabular-nums">
                  {money(slipLeft ? back.exchangeLeft : '0')}
                </p>
              </div>
              {slipLeft && sells ? (
                <ButtonLink
                  href={`/pos?slip=${encodeURIComponent(back.number)}`}
                  variant="primary"
                  className="w-full"
                >
                  {t('returns.useAtCounter')}
                </ButtonLink>
              ) : null}
            </Card>
          ) : null}
          <Card className="p-4">
            <h2 className="mb-3 text-sm font-semibold">{t('salesList.details')}</h2>
            <dl className="space-y-2.5">
              <Fact term={t('returns.at')}>
                {format.dateTime(new Date(back.createdAt), {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })}
              </Fact>
              <Fact term={t('salesList.sale')}>
                <Link href={`/sales/${back.sale.id}`} className="text-link hover:underline">
                  <span lang="en" className="tabular-nums">
                    {back.sale.number}
                  </span>
                </Link>
              </Fact>
              <Fact term={t('returns.takenAt')}>{back.location.name}</Fact>
              <Fact term={t('salesList.customer')}>
                {back.customer ? (
                  <Link
                    href={`/customers/${back.customer.id}`}
                    className="text-link hover:underline"
                  >
                    {back.customer.name}
                  </Link>
                ) : (
                  t('salesList.walkIn')
                )}
              </Fact>
              <Fact term={t('returns.by')}>{back.createdBy?.fullName ?? '—'}</Fact>
              {back.approvedBy ? (
                <Fact term={t('returns.approver')}>{back.approvedBy.fullName}</Fact>
              ) : null}
              {back.reason ? <Fact term={t('returns.reason')}>{back.reason}</Fact> : null}
            </dl>
          </Card>
        </div>
      </div>
    </>
  );
}

function Line({ term, value }: { term: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted-foreground">{term}</dt>
      <dd>{value}</dd>
    </div>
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
