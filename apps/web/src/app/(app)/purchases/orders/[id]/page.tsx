import { hasPermission, PERMISSIONS } from '@bag-erp/shared';
import { ArrowLeft, PackageCheck, Pencil } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getFormatter, getLocale, getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { ButtonLink } from '@/components/ui/button-link';
import { Card } from '@/components/ui/card';
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table';
import { OrderActionButton } from '@/features/purchasing/order-actions';
import { DocumentStatusBadge, OrderStatusBadge } from '@/features/purchasing/statuses';
import { serverApi } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatMoney, formatNumber } from '@/lib/format';
import { requireUser } from '@/lib/session';

const UUID = /^[0-9a-f-]{36}$/i;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('purchasing');
  return { title: t('ordersTitle') };
}

export default async function PurchaseOrderPage({ params }: { params: Promise<{ id: string }> }) {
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
  const { data: order } = await api.GET('/api/v1/purchase-orders/{id}', {
    params: { path: { id } },
  });
  if (!order) {
    notFound();
  }
  const n = (value: number) => formatNumber(value, locale);
  const seesCost = order.total !== undefined;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
        <ButtonLink
          href="/purchases/orders"
          variant="ghost"
          size="icon"
          className="-ml-1.5"
          aria-label={t('purchasing.ordersTitle')}
        >
          <ArrowLeft aria-hidden />
        </ButtonLink>
        <h1 lang="en" className="tabular-nums text-xl font-semibold tracking-tight">
          {order.number}
        </h1>
        <OrderStatusBadge status={order.status} />
        <span className="ml-auto flex flex-wrap items-center gap-2 max-md:w-full max-md:*:grow">
          {order.can.edit ? (
            <ButtonLink href={`/purchases/orders/${order.id}/edit`}>
              <Pencil aria-hidden />
              {t('purchasing.editOrder')}
            </ButtonLink>
          ) : null}
          {order.can.cancel ? <OrderActionButton orderId={order.id} action="cancel" /> : null}
          {order.can.close ? <OrderActionButton orderId={order.id} action="close" /> : null}
          {order.can.place ? <OrderActionButton orderId={order.id} action="place" /> : null}
          {order.can.receive ? (
            <ButtonLink href={`/purchases/receipts/new?order=${order.id}`} variant="primary">
              <PackageCheck aria-hidden />
              {t('purchasing.receiveGoods')}
            </ButtonLink>
          ) : null}
        </span>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-main-aside">
        <Card className="min-w-0 overflow-hidden">
          <h2 className="p-4 pb-3 text-sm font-semibold">{t('purchasing.itemsTitle')}</h2>
          <Table>
            <TableHead>
              <Th>{t('stock.item')}</Th>
              <Th className="text-right">{t('purchasing.ordered')}</Th>
              <Th className="text-right">{t('purchasing.received')}</Th>
              {seesCost ? <Th className="text-right">{t('purchasing.unitPrice')}</Th> : null}
            </TableHead>
            <tbody>
              {order.lines.map((line) => (
                <Tr key={line.lineId}>
                  <Td>
                    {line.productName}
                    <span className="block text-xs text-muted-foreground">
                      {line.variantLabel || t('stock.single')} ·{' '}
                      <span lang="en" className="whitespace-nowrap tabular-nums">
                        {line.sku}
                      </span>
                    </span>
                  </Td>
                  <Td className="text-right tabular-nums">{n(line.quantity)}</Td>
                  <Td
                    className={cn(
                      'text-right tabular-nums',
                      line.received >= line.quantity
                        ? 'text-success'
                        : line.received > 0 && 'text-warning',
                    )}
                  >
                    {n(line.received)}
                  </Td>
                  {seesCost ? (
                    <Td className="text-right tabular-nums">
                      {line.unitPrice ? formatMoney(line.unitPrice, locale) : '—'}
                    </Td>
                  ) : null}
                </Tr>
              ))}
            </tbody>
          </Table>
          {seesCost && order.total ? (
            <div className="flex justify-between border-t border-border px-4 py-3 font-semibold">
              <span>{t('purchasing.total')}</span>
              <span className="tabular-nums">{formatMoney(order.total, locale)}</span>
            </div>
          ) : null}
        </Card>

        <div className="min-w-0 space-y-4">
          <Card className="p-4">
            <h2 className="mb-3 text-sm font-semibold">{t('purchasing.detailsTitle')}</h2>
            <dl className="space-y-2.5">
              <Fact term={t('purchasing.supplier')}>
                <Link
                  href={`/purchases/suppliers/${order.supplier.id}`}
                  className="text-link hover:underline"
                >
                  {order.supplier.name}
                </Link>
              </Fact>
              <Fact term={t('purchasing.deliverTo')}>{order.location.name}</Fact>
              {order.expectedOn ? (
                <Fact term={t('purchasing.expectedOn')}>
                  {format.dateTime(new Date(`${order.expectedOn}T00:00:00`), {
                    dateStyle: 'medium',
                  })}
                </Fact>
              ) : null}
              {order.note ? <Fact term={t('purchasing.note')}>{order.note}</Fact> : null}
              <Fact term={t('purchasing.createdBy')}>
                {order.createdBy?.fullName ?? '—'}
                <span className="block text-xs text-muted-foreground">
                  {format.dateTime(new Date(order.createdAt), {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
                </span>
              </Fact>
            </dl>
          </Card>
          {order.receipts.length > 0 ? (
            <Card className="p-4">
              <h2 className="mb-3 text-sm font-semibold">{t('purchasing.receiptsTitle')}</h2>
              <ul className="space-y-2">
                {order.receipts.map((receipt) => (
                  <li key={receipt.id} className="flex items-center justify-between gap-2">
                    <Link
                      href={`/purchases/receipts/${receipt.id}`}
                      lang="en"
                      className="tabular-nums text-link hover:underline"
                    >
                      {receipt.number}
                    </Link>
                    <DocumentStatusBadge status={receipt.status} />
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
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
