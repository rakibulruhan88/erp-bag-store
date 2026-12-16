'use client';

import type { Sale } from '@bag-erp/shared';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { Portal } from 'radix-ui';
import { PrintedLogo } from '@/components/brand';
import { formatMoney, formatNumber } from '@/lib/format';
import { showsDue } from './customer-due';
import type { ReceiptBusiness } from './receipt';

/** A sale on A4, for a customer who wants a proper invoice. Paper only. */
export function InvoicePrint({
  sale,
  business,
  footer,
}: {
  sale: Sale;
  business: ReceiptBusiness;
  footer: string;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const format = useFormatter();
  const money = (value: string) => formatMoney(value, locale);
  const discount = (Number(sale.lineDiscount) + Number(sale.billDiscount)).toFixed(2);

  return (
    <Portal.Root className="print-root">
      <style>{`@page { size: A4; margin: 16mm 14mm; } @media print { html, body { background: #fff; } }`}</style>
      <div className="text-sm text-black">
        <header className="flex items-start justify-between gap-8 border-b border-black pb-4">
          <div>
            <PrintedLogo className="mb-2 h-14 max-w-56" />
            <p className="text-xl font-semibold">{business.name || t('app.name')}</p>
            {business.address ? <p className="mt-1">{business.address}</p> : null}
            {business.phone ? <p className="tabular-nums">{business.phone}</p> : null}
          </div>
          <div className="text-right">
            <p className="text-xl font-semibold">
              {sale.priceList === 'WHOLESALE' ? t('invoice.wholesaleTitle') : t('invoice.title')}
            </p>
            <p className="mt-1 tabular-nums">
              {t('invoice.number')}: <span lang="en">{sale.number}</span>
            </p>
            <p className="tabular-nums">
              {t('invoice.date')}:{' '}
              {format.dateTime(new Date(sale.createdAt), { dateStyle: 'medium' })}
            </p>
            <p>{sale.location.name}</p>
          </div>
        </header>
        {sale.customer ? (
          <section className="mt-4">
            <p className="text-xs font-semibold">{t('invoice.billTo')}</p>
            <p className="font-semibold">{sale.customer.name}</p>
            {sale.customerContact?.address ? <p>{sale.customerContact.address}</p> : null}
            {sale.customerContact ? (
              <p lang="en" className="tabular-nums">
                {sale.customerContact.phone}
              </p>
            ) : null}
          </section>
        ) : null}
        <table className="mt-6 w-full">
          <thead>
            <tr className="border-b border-black text-left">
              <th className="py-2 pr-2 font-semibold">{t('invoice.sl')}</th>
              <th className="py-2 pr-2 font-semibold">{t('pos.item')}</th>
              <th className="py-2 pr-2 text-right font-semibold">{t('pos.price')}</th>
              <th className="py-2 pr-2 text-right font-semibold">{t('pos.quantity')}</th>
              <th className="py-2 pr-2 text-right font-semibold">{t('pos.lineDiscount')}</th>
              <th className="py-2 text-right font-semibold">{t('pos.lineTotal')}</th>
            </tr>
          </thead>
          <tbody>
            {sale.lines.map((line, index) => (
              <tr key={line.variantId} className="border-b border-black/20 align-top">
                <td className="py-2 pr-2 tabular-nums">{formatNumber(index + 1, locale)}</td>
                <td className="py-2 pr-2">
                  {line.productName}
                  <span className="block text-xs">
                    {line.variantLabel}{' '}
                    <span lang="en" className="tabular-nums">
                      {line.sku}
                    </span>
                  </span>
                </td>
                <td className="py-2 pr-2 text-right tabular-nums">{money(line.unitPrice)}</td>
                <td className="py-2 pr-2 text-right tabular-nums">
                  {formatNumber(line.quantity, locale)}
                </td>
                <td className="py-2 pr-2 text-right tabular-nums">
                  {Number(line.discount) + Number(line.promoDiscount) > 0
                    ? `−${money((Number(line.discount) + Number(line.promoDiscount)).toFixed(2))}`
                    : '—'}
                  {line.promotion ? <span className="block text-xs">{line.promotion}</span> : null}
                </td>
                <td className="py-2 text-right tabular-nums">{money(line.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-4 ml-auto w-72 space-y-1 tabular-nums">
          <Row term={t('invoice.subtotal')} value={money(sale.gross)} />
          {Number(sale.promoDiscount) > 0 ? (
            <Row term={t('pos.promotions')} value={`−${money(sale.promoDiscount)}`} />
          ) : null}
          {Number(discount) > 0 ? (
            <Row term={t('pos.discount')} value={`−${money(discount)}`} />
          ) : null}
          <div className="border-t border-black pt-1">
            <Row term={t('pos.total')} value={money(sale.total)} strong />
          </div>
          {sale.payments.map((payment) => (
            <Row
              key={payment.method}
              term={t(`pos.methods.${payment.method}`)}
              value={money(payment.amount)}
            />
          ))}
          {showsDue(sale.customerDue) ? (
            <div className="mt-2 space-y-1 border-t border-black pt-2">
              <Row term={t('receipt.previousDue')} value={money(sale.customerDue.before)} />
              <Row term={t('receipt.dueThisBill')} value={money(sale.customerDue.thisBill)} />
              <Row term={t('receipt.dueNow')} value={money(sale.customerDue.after)} strong />
            </div>
          ) : null}
        </div>
        <footer className="mt-12 flex items-end justify-between gap-8 text-xs">
          <p className="max-w-sm">{footer}</p>
          <p>
            {t('receipt.cashier')}: {sale.cashier?.fullName ?? '—'}
          </p>
        </footer>
      </div>
    </Portal.Root>
  );
}

function Row({ term, value, strong = false }: { term: string; value: string; strong?: boolean }) {
  return (
    <div
      className={strong ? 'flex justify-between text-base font-semibold' : 'flex justify-between'}
    >
      <span>{term}</span>
      <span>{value}</span>
    </div>
  );
}
