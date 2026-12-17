import { hasPermission, OWNER_ROLE_KEY, PERMISSIONS, type Sale } from '@bag-erp/shared';
import { ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getFormatter, getLocale, getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { ButtonLink } from '@/components/ui/button-link';
import { Card } from '@/components/ui/card';
import { StatusBadge } from '@/components/ui/status-badge';
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table';
import { ReprintButton } from '@/features/pos/reprint-button';
import { VoidSaleButton } from '@/features/sales/void-sale-button';
import { serverApi } from '@/lib/api';
import { formatMoney, formatNumber } from '@/lib/format';
import { requireUser } from '@/lib/session';
import { showsDue } from '@/features/pos/customer-due';

const UUID = /^[0-9a-f-]{36}$/i;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('salesList');
  return { title: t('sale') };
}

export default async function SalePage({ params }: { params: Promise<{ id: string }> }) {
  const [t, format, locale, me, { id }] = await Promise.all([
    getTranslations(),
    getFormatter(),
    getLocale(),
    requireUser(),
    params,
  ]);
  if (!hasPermission(me, PERMISSIONS.SALE_VIEW)) {
    return <AccessDenied />;
  }
  if (!UUID.test(id)) {
    notFound();
  }
  const api = await serverApi();
  const isOwner = me.grants.some((grant) => grant.role.key === OWNER_ROLE_KEY);
  const [{ data: row }, { data: rules }, controls] = await Promise.all([
    api.GET('/api/v1/sales/{id}', { params: { path: { id } } }),
    api.GET('/api/v1/settings/sales'),
    // Only an owner may decide their own work, and only while this is on.
    isOwner ? api.GET('/api/v1/settings/controls') : Promise.resolve(null),
  ]);
  const selfOk = controls?.data?.ownerSelfApproval === true;
  if (!row) {
    notFound();
  }
  const sale: Sale = row;
  // Printed with the store's own phone and address when it has them.
  const { data: business } = await api.GET('/api/v1/settings/business', {
    params: { query: { locationId: sale.location.id } },
  });
  const money = (value: string) => formatMoney(value, locale);
  const seesCost = sale.profit !== undefined;
  const showDiscount = sale.lines.some(
    (line) => Number(line.discount) > 0 || Number(line.promoDiscount) > 0,
  );
  const showReturned = sale.lines.some((line) => line.returned.quantity > 0);
  const posted = sale.status === 'POSTED';
  const canReturn =
    posted &&
    hasPermission(me, PERMISSIONS.SALE_RETURN) &&
    sale.lines.some((line) => line.returned.quantity < line.quantity);
  const voidsAlone =
    hasPermission(me, PERMISSIONS.SALE_VOID, sale.location.id) &&
    (me.id !== sale.cashier?.id || selfOk);
  const canVoid =
    posted &&
    sale.shiftOpen &&
    sale.returns.length === 0 &&
    (voidsAlone || hasPermission(me, PERMISSIONS.SALE_CREATE, sale.location.id));

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
        <ButtonLink
          href="/sales"
          variant="ghost"
          size="icon"
          className="-ml-1.5"
          aria-label={t('salesList.title')}
        >
          <ArrowLeft aria-hidden />
        </ButtonLink>
        <h1 lang="en" className="text-xl font-semibold tracking-tight tabular-nums">
          {sale.number}
        </h1>
        {sale.voided ? <StatusBadge tone="danger">{t('salesList.voided')}</StatusBadge> : null}
        {sale.priceList === 'WHOLESALE' ? (
          <StatusBadge tone="info">{t('salesList.wholesale')}</StatusBadge>
        ) : null}
        <span className="ml-auto flex flex-wrap items-center gap-2 max-md:w-full max-md:*:grow">
          {canVoid ? (
            <VoidSaleButton saleId={sale.id} number={sale.number} needsManager={!voidsAlone} />
          ) : null}
          {canReturn ? (
            <ButtonLink href={`/sales/${sale.id}/return`}>{t('salesList.returnItems')}</ButtonLink>
          ) : null}
          <ReprintButton
            sale={sale}
            business={business ?? { name: '', phone: '', address: '' }}
            footer={rules?.receiptFooter ?? ''}
          />
        </span>
      </div>
      {sale.voided ? (
        <Card className="mb-4 border-l-2 border-l-critical p-4">
          <p className="font-medium">
            {t('salesList.voidedBanner', {
              date: format.dateTime(new Date(sale.voided.at), {
                dateStyle: 'medium',
                timeStyle: 'short',
              }),
              name: sale.voided.by?.fullName ?? '—',
            })}
          </p>
          <p className="mt-1 text-muted-foreground">{sale.voided.reason}</p>
          {sale.voided.approvedBy ? (
            <p className="mt-1 text-xs text-muted-foreground">
              {t('salesList.voidedApproved', { name: sale.voided.approvedBy.fullName })}
            </p>
          ) : null}
        </Card>
      ) : null}
      <div className="grid items-start gap-4 lg:grid-cols-main-aside">
        <Card className="min-w-0 overflow-hidden">
          <Table>
            <TableHead>
              <Th>{t('pos.item')}</Th>
              <Th className="text-right">{t('pos.price')}</Th>
              <Th className="text-right">{t('pos.quantity')}</Th>
              {showDiscount ? <Th className="text-right">{t('pos.lineDiscount')}</Th> : null}
              {showReturned ? <Th className="text-right">{t('salesList.returned')}</Th> : null}
              <Th className="text-right">{t('pos.lineTotal')}</Th>
            </TableHead>
            <tbody>
              {sale.lines.map((line) => (
                <Tr key={line.variantId}>
                  <Td>
                    {line.productName}
                    <span className="block text-xs text-muted-foreground">
                      {line.variantLabel || t('stock.single')}{' '}
                      <span lang="en" className="whitespace-nowrap tabular-nums">
                        {line.sku}
                      </span>
                    </span>
                  </Td>
                  <Td className="text-right whitespace-nowrap tabular-nums">
                    {money(line.unitPrice)}
                    {line.listPrice !== line.unitPrice ? (
                      <span className="block text-xs text-muted-foreground">
                        {t('pos.listWas', { price: money(line.listPrice) })}
                      </span>
                    ) : null}
                  </Td>
                  <Td className="text-right tabular-nums">{formatNumber(line.quantity, locale)}</Td>
                  {showDiscount ? (
                    <Td className="text-right whitespace-nowrap tabular-nums">
                      {Number(line.discount) > 0 ? `−${money(line.discount)}` : null}
                      {Number(line.promoDiscount) > 0 ? (
                        <span className="block text-xs text-success">
                          {line.promotion} −{money(line.promoDiscount)}
                        </span>
                      ) : null}
                      {Number(line.discount) === 0 && Number(line.promoDiscount) === 0 ? '—' : null}
                    </Td>
                  ) : null}
                  {showReturned ? (
                    <Td className="text-right tabular-nums text-muted-foreground">
                      {line.returned.quantity > 0
                        ? formatNumber(line.returned.quantity, locale)
                        : '—'}
                    </Td>
                  ) : null}
                  <Td className="text-right font-medium whitespace-nowrap tabular-nums">
                    {money(line.total)}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
          <dl className="space-y-1.5 border-t border-border p-4 tabular-nums">
            <Line term={t('salesList.gross')} value={money(sale.gross)} />
            {Number(sale.promoDiscount) > 0 ? (
              <Line term={t('salesList.promoDiscount')} value={`−${money(sale.promoDiscount)}`} />
            ) : null}
            {Number(sale.lineDiscount) > 0 ? (
              <Line term={t('salesList.lineDiscounts')} value={`−${money(sale.lineDiscount)}`} />
            ) : null}
            {Number(sale.billDiscount) > 0 ? (
              <Line term={t('salesList.billDiscount')} value={`−${money(sale.billDiscount)}`} />
            ) : null}
            <div className="flex items-baseline justify-between border-t border-border pt-2">
              <dt className="font-medium">{t('salesList.total')}</dt>
              <dd className="text-xl font-semibold">{money(sale.total)}</dd>
            </div>
          </dl>
        </Card>
        <div className="min-w-0 space-y-4">
          <Card className="p-4">
            <h2 className="mb-3 text-sm font-semibold">{t('salesList.payments')}</h2>
            <dl className="space-y-1.5 tabular-nums">
              {sale.payments.map((payment, index) => {
                const note = payment.returnNumber ?? payment.reference;
                return (
                  <Line
                    key={`${payment.method}-${index}`}
                    term={
                      note
                        ? `${t(`pos.methods.${payment.method}`)} (${note})`
                        : t(`pos.methods.${payment.method}`)
                    }
                    value={money(payment.amount)}
                  />
                );
              })}
              {sale.cashTendered ? (
                <Line term={t('salesList.cashReceived')} value={money(sale.cashTendered)} />
              ) : null}
              {Number(sale.change) > 0 ? (
                <Line term={t('salesList.change')} value={money(sale.change)} />
              ) : null}
            </dl>
            {seesCost ? (
              <p className="mt-3 border-t border-border pt-3 tabular-nums">
                {sale.profit === null || sale.profit === undefined ? (
                  <span className="text-muted-foreground">{t('salesList.profitUnknown')}</span>
                ) : (
                  <span className="flex justify-between">
                    <span>{t('salesList.profit')}</span>
                    <span
                      className={
                        Number(sale.profit) < 0 ? 'font-medium text-danger' : 'font-medium'
                      }
                    >
                      {money(sale.profit)}
                    </span>
                  </span>
                )}
              </p>
            ) : null}
          </Card>
          {showsDue(sale.customerDue) ? (
            <Card className="p-4">
              <h2 className="mb-3 text-sm font-semibold">{t('salesList.customerDueTitle')}</h2>
              <dl className="space-y-1.5 tabular-nums">
                <Line term={t('receipt.previousDue')} value={money(sale.customerDue.before)} />
                <Line term={t('receipt.dueThisBill')} value={money(sale.customerDue.thisBill)} />
                <div className="flex justify-between gap-3 border-t border-border pt-1.5 font-semibold">
                  <dt>{t('receipt.dueNow')}</dt>
                  <dd>{money(sale.customerDue.after)}</dd>
                </div>
              </dl>
              <p className="mt-2 text-xs text-muted-foreground">{t('salesList.customerDueHint')}</p>
            </Card>
          ) : null}
          {sale.returns.length > 0 ? (
            <Card className="p-4">
              <h2 className="mb-3 text-sm font-semibold">{t('salesList.returnsTitle')}</h2>
              <ul className="space-y-2 tabular-nums">
                {sale.returns.map((back) => (
                  <li key={back.id} className="flex items-baseline justify-between gap-3">
                    <Link href={`/sale-returns/${back.id}`} className="text-link hover:underline">
                      <span lang="en">{back.number}</span>
                    </Link>
                    <span className="text-xs text-muted-foreground">
                      {format.dateTime(new Date(back.createdAt), { dateStyle: 'medium' })}
                    </span>
                    <span className="ml-auto">{money(back.value)}</span>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
          <Card className="p-4">
            <h2 className="mb-3 text-sm font-semibold">{t('salesList.details')}</h2>
            <dl className="space-y-2.5">
              <Fact term={t('salesList.soldAt')}>
                {format.dateTime(new Date(sale.createdAt), {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })}
              </Fact>
              <Fact term={t('salesList.store')}>{sale.location.name}</Fact>
              <Fact term={t('salesList.customer')}>
                {sale.customer ? (
                  <Link
                    href={`/customers/${sale.customer.id}`}
                    className="text-link hover:underline"
                  >
                    {sale.customer.name}
                  </Link>
                ) : (
                  t('salesList.walkIn')
                )}
              </Fact>
              <Fact term={t('salesList.cashier')}>{sale.cashier?.fullName ?? '—'}</Fact>
              {sale.approvedBy ? (
                <Fact term={t('salesList.approvedBy')}>{sale.approvedBy.fullName}</Fact>
              ) : null}
              <Fact term={t('salesList.shift')}>
                <span lang="en" className="tabular-nums">
                  {sale.shiftNumber}
                </span>
              </Fact>
            </dl>
            {posted && sale.age.lateForReturn ? (
              <p className="mt-3 border-t border-border pt-3 text-xs text-muted-foreground">
                {t('salesList.lateForReturn', { days: sale.age.days })}
              </p>
            ) : null}
            {posted && !sale.shiftOpen && hasPermission(me, PERMISSIONS.SALE_VOID) ? (
              <p className="mt-3 border-t border-border pt-3 text-xs text-muted-foreground">
                {t('salesList.voidClosed')}
              </p>
            ) : null}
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
