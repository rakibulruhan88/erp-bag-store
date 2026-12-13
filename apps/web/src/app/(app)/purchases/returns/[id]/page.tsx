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
import { VoidReturnButton } from '@/features/purchasing/payment-actions';
import { DocumentStatusBadge } from '@/features/purchasing/statuses';
import { serverApi } from '@/lib/api';
import { formatMoney, formatNumber } from '@/lib/format';
import { requireUser } from '@/lib/session';

const UUID = /^[0-9a-f-]{36}$/i;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('purchasing');
  return { title: t('returnsTitle') };
}

export default async function PurchaseReturnPage({ params }: { params: Promise<{ id: string }> }) {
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
  const { data: row } = await api.GET('/api/v1/purchase-returns/{id}', {
    params: { path: { id } },
  });
  if (!row) {
    notFound();
  }
  const seesCost = row.total !== undefined;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
        <ButtonLink
          href="/purchases/returns"
          variant="ghost"
          size="icon"
          className="-ml-1.5"
          aria-label={t('purchasing.returnsTitle')}
        >
          <ArrowLeft aria-hidden />
        </ButtonLink>
        <h1 lang="en" className="tabular-nums text-xl font-semibold tracking-tight">
          {row.number}
        </h1>
        <DocumentStatusBadge status={row.status} />
        {row.can.void ? (
          <span className="ml-auto">
            <VoidReturnButton returnId={row.id} number={row.number} />
          </span>
        ) : null}
      </div>
      {row.voidReason ? (
        <p className="mb-4 text-muted-foreground">
          {t('purchasing.voidedBecause', {
            who: row.voidedBy?.fullName ?? '—',
            reason: row.voidReason,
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
              {seesCost ? <Th className="text-right">{t('purchasing.landedCost')}</Th> : null}
            </TableHead>
            <tbody>
              {row.lines.map((line) => (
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
                    <Td className="text-right whitespace-nowrap tabular-nums">
                      {line.unitCost ? formatMoney(line.unitCost, locale) : '—'}
                    </Td>
                  ) : null}
                </Tr>
              ))}
            </tbody>
          </Table>
          {seesCost && row.total ? (
            <div className="flex justify-between border-t border-border px-4 py-3 font-semibold">
              <span>{t('purchasing.credited')}</span>
              <span className="tabular-nums">{formatMoney(row.total, locale)}</span>
            </div>
          ) : null}
        </Card>
        <Card className="min-w-0 p-4">
          <h2 className="mb-3 text-sm font-semibold">{t('purchasing.detailsTitle')}</h2>
          <dl className="space-y-2.5">
            <Fact term={t('purchasing.supplier')}>
              <Link
                href={`/purchases/suppliers/${row.supplier.id}`}
                className="text-link hover:underline"
              >
                {row.supplier.name}
              </Link>
            </Fact>
            <Fact term={t('purchasing.returnFrom')}>{row.location.name}</Fact>
            {row.receipt ? (
              <Fact term={t('purchasing.receipt')}>
                <Link
                  href={`/purchases/receipts/${row.receipt.id}`}
                  lang="en"
                  className="tabular-nums text-link hover:underline"
                >
                  {row.receipt.number}
                </Link>
              </Fact>
            ) : null}
            {row.note ? <Fact term={t('purchasing.returnWhy')}>{row.note}</Fact> : null}
            <Fact term={t('purchasing.createdBy')}>
              {row.createdBy?.fullName ?? '—'}
              <span className="block text-xs text-muted-foreground">
                {format.dateTime(new Date(row.createdAt), {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })}
              </span>
            </Fact>
          </dl>
        </Card>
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
