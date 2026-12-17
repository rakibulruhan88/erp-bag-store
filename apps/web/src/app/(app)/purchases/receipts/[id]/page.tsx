import { hasPermission, PERMISSIONS } from '@bag-erp/shared';
import { ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getFormatter, getLocale, getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { ButtonLink } from '@/components/ui/button-link';
import { Card } from '@/components/ui/card';
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table';
import { VoidReceiptButton } from '@/features/purchasing/payment-actions';
import { DocumentStatusBadge } from '@/features/purchasing/statuses';
import { serverApi } from '@/lib/api';
import { formatMoney, formatNumber } from '@/lib/format';
import { requireUser } from '@/lib/session';

const UUID = /^[0-9a-f-]{36}$/i;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('purchasing');
  return { title: t('receiptsTitle') };
}

export default async function GoodsReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const [t, format, locale, me, { id }] = await Promise.all([
    getTranslations(),
    getFormatter(),
    getLocale(),
    requireUser(),
    params,
  ]);
  if (!hasPermission(me, PERMISSIONS.PURCHASE_VIEW)) {
    return <AccessDenied />;
  }
  if (!UUID.test(id)) {
    notFound();
  }
  const api = await serverApi();
  const { data: receipt } = await api.GET('/api/v1/goods-receipts/{id}', {
    params: { path: { id } },
  });
  if (!receipt) {
    notFound();
  }
  const money = (value: string) => formatMoney(value, locale);
  const seesCost = receipt.money !== null;
  const day = (value: string) =>
    format.dateTime(new Date(`${value}T00:00:00`), { dateStyle: 'medium' });

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
        <ButtonLink
          href="/purchases/receipts"
          variant="ghost"
          size="icon"
          className="-ml-1.5"
          aria-label={t('purchasing.receiptsTitle')}
        >
          <ArrowLeft aria-hidden />
        </ButtonLink>
        <h1 lang="en" className="tabular-nums text-xl font-semibold tracking-tight">
          {receipt.number}
        </h1>
        <DocumentStatusBadge status={receipt.status} />
        <span className="ml-auto flex flex-wrap items-center gap-2 max-md:w-full max-md:*:grow">
          <ButtonLink href={`/labels?receipt=${receipt.id}`}>
            {t('purchasing.printLabels')}
          </ButtonLink>
          {receipt.can.return ? (
            <ButtonLink href={`/purchases/returns/new?receipt=${receipt.id}`}>
              {t('purchasing.returnGoods')}
            </ButtonLink>
          ) : null}
          {receipt.can.void ? (
            <VoidReceiptButton receiptId={receipt.id} number={receipt.number} />
          ) : null}
        </span>
      </div>
      {receipt.voidReason ? (
        <p className="mb-4 text-muted-foreground">
          {t('purchasing.voidedBecause', {
            who: receipt.voidedBy?.fullName ?? '—',
            reason: receipt.voidReason,
          })}
        </p>
      ) : null}

      <div className="grid items-start gap-4 lg:grid-cols-main-aside">
        <Card className="min-w-0 overflow-hidden">
          <h2 className="p-4 pb-3 text-sm font-semibold">{t('purchasing.itemsTitle')}</h2>
          <Table>
            <TableHead>
              <Th>{t('stock.item')}</Th>
              <Th className="text-right">{t('purchasing.quantity')}</Th>
              {seesCost ? <Th className="text-right">{t('purchasing.unitPrice')}</Th> : null}
              {seesCost ? <Th className="text-right">{t('purchasing.landedCost')}</Th> : null}
            </TableHead>
            <tbody>
              {receipt.lines.map((line) => (
                <Tr key={line.variantId}>
                  <Td>
                    {line.productName}
                    <span className="block text-xs text-muted-foreground">
                      {line.variantLabel || t('stock.single')} ·{' '}
                      <span lang="en" className="whitespace-nowrap tabular-nums">
                        {line.sku}
                      </span>
                    </span>
                  </Td>
                  <Td className="text-right tabular-nums">{formatNumber(line.quantity, locale)}</Td>
                  {seesCost ? (
                    <Td className="text-right tabular-nums">
                      {line.unitPrice ? money(line.unitPrice) : '—'}
                    </Td>
                  ) : null}
                  {seesCost ? (
                    <Td className="text-right tabular-nums">
                      {line.landedUnitCost ? money(line.landedUnitCost) : '—'}
                    </Td>
                  ) : null}
                </Tr>
              ))}
            </tbody>
          </Table>
        </Card>

        <div className="min-w-0 space-y-4">
          {receipt.money ? (
            <Card className="p-4">
              <dl className="divide-y divide-border">
                <Row term={t('purchasing.subtotal')} value={money(receipt.money.subtotal)} />
                <Row term={t('purchasing.discount')} value={`−${money(receipt.money.discount)}`} />
                <Row term={t('purchasing.transport')} value={money(receipt.money.transportCost)} />
                <Row term={t('purchasing.total')} value={money(receipt.money.total)} strong />
                <Row term={t('purchasing.paidOnReceipt')} value={money(receipt.money.paid)} />
              </dl>
              {receipt.payments.length > 0 ? (
                <ul className="mt-3 space-y-1 text-xs">
                  {receipt.payments.map((payment) => (
                    <li key={payment.id} className="flex items-center justify-between gap-2">
                      <Link
                        href={`/purchases/suppliers/${receipt.supplier.id}#payment-${payment.id}`}
                        lang="en"
                        className="tabular-nums text-link hover:underline"
                      >
                        {payment.number}
                      </Link>
                      <span className="tabular-nums">{money(payment.amount)}</span>
                      <DocumentStatusBadge status={payment.status} />
                    </li>
                  ))}
                </ul>
              ) : null}
            </Card>
          ) : null}
          <Card className="p-4">
            <h2 className="mb-3 text-sm font-semibold">{t('purchasing.detailsTitle')}</h2>
            <dl className="space-y-2.5">
              <Fact term={t('purchasing.supplier')}>
                <Link
                  href={`/purchases/suppliers/${receipt.supplier.id}`}
                  className="text-link hover:underline"
                >
                  {receipt.supplier.name}
                </Link>
              </Fact>
              <Fact term={t('purchasing.receivedAt')}>{receipt.location.name}</Fact>
              {receipt.order ? (
                <Fact term={t('purchasing.order')}>
                  <Link
                    href={`/purchases/orders/${receipt.order.id}`}
                    lang="en"
                    className="tabular-nums text-link hover:underline"
                  >
                    {receipt.order.number}
                  </Link>
                </Fact>
              ) : null}
              {receipt.supplierBillNo ? (
                <Fact term={t('purchasing.billNo')}>{receipt.supplierBillNo}</Fact>
              ) : null}
              <Fact term={t('purchasing.billDate')}>{day(receipt.billDate)}</Fact>
              <Fact term={t('purchasing.dueDate')}>{day(receipt.dueDate)}</Fact>
              {receipt.note ? <Fact term={t('purchasing.note')}>{receipt.note}</Fact> : null}
              <Fact term={t('purchasing.receivedBy')}>
                {receipt.receivedBy?.fullName ?? '—'}
                <span className="block text-xs text-muted-foreground">
                  {format.dateTime(new Date(receipt.receivedAt), {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
                </span>
              </Fact>
            </dl>
          </Card>
        </div>
      </div>
    </>
  );
}

function Row({ term, value, strong = false }: { term: string; value: string; strong?: boolean }) {
  return (
    <div
      className={
        strong
          ? 'flex justify-between gap-3 py-1.5 font-semibold'
          : 'flex justify-between gap-3 py-1.5'
      }
    >
      <dt>{term}</dt>
      <dd className="tabular-nums">{value}</dd>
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
