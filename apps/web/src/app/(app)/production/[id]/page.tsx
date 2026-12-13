import { hasPermission, PERMISSIONS } from '@bag-erp/shared';
import { ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getFormatter, getLocale, getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { ButtonLink } from '@/components/ui/button-link';
import { Card } from '@/components/ui/card';
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table';
import { VoidProductionButton } from '@/features/purchasing/payment-actions';
import { DocumentStatusBadge } from '@/features/purchasing/statuses';
import { serverApi } from '@/lib/api';
import { formatMoney, formatNumber } from '@/lib/format';
import { requireUser } from '@/lib/session';

const UUID = /^[0-9a-f-]{36}$/i;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('production');
  return { title: t('title') };
}

export default async function ProductionReceiptPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [t, format, locale, me, { id }] = await Promise.all([
    getTranslations(),
    getFormatter(),
    getLocale(),
    requireUser(),
    params,
  ]);
  if (!hasPermission(me, PERMISSIONS.STOCK_VIEW)) {
    return <AccessDenied />;
  }
  if (!UUID.test(id)) {
    notFound();
  }
  const api = await serverApi();
  const { data: row } = await api.GET('/api/v1/production-receipts/{id}', {
    params: { path: { id } },
  });
  if (!row) {
    notFound();
  }
  const seesCost = row.lines.some((line) => line.unitCost !== undefined);

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
        <ButtonLink
          href="/production"
          variant="ghost"
          size="icon"
          className="-ml-1.5"
          aria-label={t('production.title')}
        >
          <ArrowLeft aria-hidden />
        </ButtonLink>
        <h1 lang="en" className="tabular-nums text-xl font-semibold tracking-tight">
          {row.number}
        </h1>
        <DocumentStatusBadge status={row.status} />
        {row.can.void ? (
          <span className="ml-auto">
            <VoidProductionButton receiptId={row.id} number={row.number} />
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
          <h2 className="p-4 pb-3 text-sm font-semibold">{t('production.itemsTitle')}</h2>
          <Table>
            <TableHead>
              <Th>{t('stock.item')}</Th>
              <Th className="text-right">{t('purchasing.quantity')}</Th>
              {seesCost ? <Th className="text-right">{t('production.costEach')}</Th> : null}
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
                      {line.unitCost
                        ? formatMoney(line.unitCost, locale)
                        : t('production.costUnknown')}
                    </Td>
                  ) : null}
                </Tr>
              ))}
            </tbody>
          </Table>
        </Card>
        <Card className="min-w-0 p-4">
          <h2 className="mb-3 text-sm font-semibold">{t('purchasing.detailsTitle')}</h2>
          <dl className="space-y-2.5">
            <Fact term={t('production.putInto')}>{row.location.name}</Fact>
            {row.note ? <Fact term={t('purchasing.note')}>{row.note}</Fact> : null}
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
