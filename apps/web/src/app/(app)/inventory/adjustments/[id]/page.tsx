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
import { AdjustmentActions } from '@/features/inventory/adjustment-actions';
import { AdjustmentStatusBadge } from '@/features/inventory/adjustment-status';
import { serverApi } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatMoney, formatNumber } from '@/lib/format';
import { requireUser } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('adjustments');
  return { title: t('title') };
}

export default async function AdjustmentPage({ params }: { params: Promise<{ id: string }> }) {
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
  const api = await serverApi();
  const { data: adjustment } = await api.GET('/api/v1/inventory/adjustments/{id}', {
    params: { path: { id } },
  });
  if (!adjustment) {
    notFound();
  }
  const n = (value: number) => formatNumber(value, locale);
  const signed = (value: number) => (value > 0 ? `+${n(value)}` : `−${n(-value)}`);
  const pending = adjustment.status === 'PENDING';
  const showsCost =
    adjustment.items.some((item) => item.unitCost !== undefined) && adjustment.reason === 'OPENING';
  const when = (iso: string) =>
    format.dateTime(new Date(iso), { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
        <ButtonLink
          href="/inventory/adjustments"
          variant="ghost"
          size="icon"
          className="-ml-1.5"
          aria-label={t('adjustments.title')}
        >
          <ArrowLeft aria-hidden />
        </ButtonLink>
        <h1 lang="en" className="tabular-nums text-xl font-semibold tracking-tight">
          {adjustment.number}
        </h1>
        <AdjustmentStatusBadge status={adjustment.status} />
        {adjustment.canDecide ? (
          <span className="ml-auto">
            <AdjustmentActions id={adjustment.id} />
          </span>
        ) : null}
      </div>

      {pending && !adjustment.canDecide ? (
        <p className="mb-4 text-muted-foreground">
          {adjustment.requestedBy?.id === me.id
            ? t('adjustments.pendingYours')
            : t('adjustments.pendingOther')}
        </p>
      ) : null}

      <div className="grid items-start gap-4 lg:grid-cols-main-aside">
        <Card className="min-w-0 overflow-hidden">
          <h2 className="p-4 pb-3 text-sm font-semibold">{t('adjustments.itemsTitle')}</h2>
          <Table>
            <TableHead>
              <Th>{t('stock.item')}</Th>
              <Th className="text-right">{t('adjustments.change')}</Th>
              {showsCost ? <Th className="text-right">{t('opening.unitCost')}</Th> : null}
              <Th className="text-right">{t('adjustments.nowAt')}</Th>
              {pending ? <Th className="text-right">{t('adjustments.afterChange')}</Th> : null}
            </TableHead>
            <tbody>
              {adjustment.items.map((item) => {
                const after = item.onHand + item.quantity;
                return (
                  <Tr key={item.variantId}>
                    <Td>
                      {item.productName}
                      <span className="block text-xs text-muted-foreground">
                        {item.variantLabel || t('stock.single')} ·{' '}
                        <span lang="en" className="whitespace-nowrap tabular-nums">
                          {item.sku}
                        </span>
                      </span>
                    </Td>
                    <Td
                      className={cn(
                        'text-right font-medium tabular-nums',
                        item.quantity > 0 ? 'text-success' : 'text-danger',
                      )}
                    >
                      {signed(item.quantity)}
                    </Td>
                    {showsCost ? (
                      <Td className="text-right tabular-nums">
                        {item.unitCost ? formatMoney(item.unitCost, locale) : '—'}
                      </Td>
                    ) : null}
                    <Td className="text-right tabular-nums">{n(item.onHand)}</Td>
                    {pending ? (
                      <Td
                        className={cn(
                          'text-right tabular-nums',
                          after < 0 && 'font-medium text-danger',
                        )}
                      >
                        {n(after)}
                      </Td>
                    ) : null}
                  </Tr>
                );
              })}
            </tbody>
          </Table>
        </Card>

        <Card className="min-w-0 p-4">
          <h2 className="mb-3 text-sm font-semibold">{t('adjustments.detailsTitle')}</h2>
          <dl className="space-y-2.5">
            <Fact term={t('stock.location')}>
              {adjustment.location.name} ({adjustment.location.code})
            </Fact>
            <Fact term={t('adjustments.reason')}>
              {t(`adjustments.reasons.${adjustment.reason}`)}
            </Fact>
            {adjustment.note ? <Fact term={t('adjustments.note')}>{adjustment.note}</Fact> : null}
            {adjustment.stockCount ? (
              <Fact term={t('adjustments.fromCount')}>
                <Link
                  href={`/inventory/counts/${adjustment.stockCount.id}`}
                  lang="en"
                  className="tabular-nums text-link hover:underline"
                >
                  {adjustment.stockCount.number}
                </Link>
              </Fact>
            ) : null}
            <Fact term={t('adjustments.requestedBy')}>
              {adjustment.requestedBy?.fullName ?? '—'}
              <span className="block text-xs text-muted-foreground">
                {when(adjustment.requestedAt)}
              </span>
            </Fact>
            {adjustment.decidedAt ? (
              <Fact term={t('adjustments.decidedBy')}>
                {adjustment.decidedBy?.fullName ?? '—'}
                <span className="block text-xs text-muted-foreground">
                  {when(adjustment.decidedAt)}
                </span>
              </Fact>
            ) : null}
            {adjustment.decisionNote ? (
              <Fact term={t('adjustments.decisionNote')}>{adjustment.decisionNote}</Fact>
            ) : null}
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
