'use client';

import type { Sale } from '@bag-erp/shared';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { Portal } from 'radix-ui';
import { formatMoney, formatNumber } from '@/lib/format';
import { showsDue } from './customer-due';
import { A4, PaperRow, SheetHead, TotalTag, type ReceiptBusiness } from './paper';

/** A sale on A4, for a customer who wants a proper invoice. Paper or PDF only. */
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
  const cutOf = (line: Sale['lines'][number]) =>
    (Number(line.discount) + Number(line.promoDiscount)).toFixed(2);
  // A column of dashes says nothing: it is there only when something came off a line.
  const showsCut = sale.lines.some((line) => Number(cutOf(line)) > 0);
  const pieces = sale.lines.reduce((sum, line) => sum + line.quantity, 0);

  return (
    <Portal.Root className="print-root">
      <style>{A4}</style>
      <div className="px-0.5 text-sm leading-snug text-black">
        <SheetHead
          business={business}
          title={sale.priceList === 'WHOLESALE' ? t('invoice.wholesaleTitle') : t('invoice.title')}
          voided={sale.voided ? t('salesList.voided') : null}
        />
        <section className="mt-7 grid grid-cols-2 gap-10 border-t-2 border-black pt-4">
          <div>
            {sale.customer ? (
              <>
                <p className="text-xs">{t('invoice.billTo')}</p>
                <p className="mt-0.5 text-lg font-semibold">{sale.customer.name}</p>
                {sale.customerContact?.address ? <p>{sale.customerContact.address}</p> : null}
                {sale.customerContact ? (
                  <p lang="en" className="tabular-nums">
                    {sale.customerContact.phone}
                  </p>
                ) : null}
              </>
            ) : null}
          </div>
          <dl className="space-y-1">
            <PaperRow term={t('invoice.number')} value={sale.number} strong />
            <PaperRow
              term={t('invoice.date')}
              value={format.dateTime(new Date(sale.createdAt), { dateStyle: 'long' })}
            />
            <PaperRow term={t('invoice.soldAt')} value={sale.location.name} />
            <PaperRow term={t('receipt.cashier')} value={sale.cashier?.fullName ?? '—'} />
          </dl>
        </section>

        <table className="mt-7 w-full">
          <thead>
            <tr className="border-y border-black text-left text-xs">
              <th className="w-8 py-2 pr-2 font-medium">{t('invoice.sl')}</th>
              <th className="py-2 pr-3 font-medium">{t('pos.item')}</th>
              <th className="py-2 pr-3 text-right font-medium">{t('pos.quantity')}</th>
              <th className="py-2 pr-3 text-right font-medium">{t('pos.price')}</th>
              {showsCut ? (
                <th className="py-2 pr-3 text-right font-medium">{t('pos.discount')}</th>
              ) : null}
              <th className="py-2 text-right font-medium">{t('pos.lineTotal')}</th>
            </tr>
          </thead>
          <tbody>
            {sale.lines.map((line, index) => (
              <tr
                key={line.saleLineId}
                className="border-b border-black/25 align-top break-inside-avoid"
              >
                <td className="py-2.5 pr-2 tabular-nums">{formatNumber(index + 1, locale)}</td>
                <td className="py-2.5 pr-3">
                  <span className="font-medium">{line.productName}</span>
                  <span className="block text-xs">
                    {line.variantLabel}{' '}
                    <span lang="en" className="whitespace-nowrap tabular-nums">
                      {line.sku}
                    </span>
                  </span>
                </td>
                <td className="py-2.5 pr-3 text-right tabular-nums">
                  {formatNumber(line.quantity, locale)}
                </td>
                <td className="py-2.5 pr-3 text-right whitespace-nowrap tabular-nums">
                  {money(line.unitPrice)}
                </td>
                {showsCut ? (
                  <td className="py-2.5 pr-3 text-right whitespace-nowrap tabular-nums">
                    {Number(cutOf(line)) > 0 ? `−${money(cutOf(line))}` : '—'}
                    {line.promotion ? (
                      <span className="block text-xs">{line.promotion}</span>
                    ) : null}
                  </td>
                ) : null}
                <td className="py-2.5 text-right font-medium whitespace-nowrap tabular-nums">
                  {money(line.total)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <section className="mt-5 grid grid-cols-2 gap-10 break-inside-avoid">
          <div>
            <p className="mb-1 text-xs">{t('pos.payment')}</p>
            <dl className="space-y-1">
              {sale.payments.map((payment, index) => (
                <PaperRow
                  key={index}
                  term={t(`pos.methods.${payment.method}`)}
                  value={money(payment.amount)}
                />
              ))}
              {showsDue(sale.customerDue) ? (
                <div className="mt-3 space-y-1 border-t border-black/25 pt-3">
                  <PaperRow
                    term={t('receipt.previousDue')}
                    value={money(sale.customerDue.before)}
                  />
                  <PaperRow
                    term={t('receipt.dueThisBill')}
                    value={money(sale.customerDue.thisBill)}
                  />
                  <PaperRow
                    term={t('receipt.dueNow')}
                    value={money(sale.customerDue.after)}
                    strong
                  />
                </div>
              ) : null}
            </dl>
          </div>
          <div>
            <dl className="space-y-1">
              <PaperRow
                term={`${t('invoice.subtotal')} (${t('receipt.pieces', { count: pieces })})`}
                value={money(sale.gross)}
              />
              {Number(sale.promoDiscount) > 0 ? (
                <PaperRow term={t('pos.promotions')} value={`−${money(sale.promoDiscount)}`} />
              ) : null}
              {Number(discount) > 0 ? (
                <PaperRow term={t('pos.discount')} value={`−${money(discount)}`} />
              ) : null}
            </dl>
            <TotalTag label={t('pos.total')} value={money(sale.total)} className="mt-3 py-3" />
          </div>
        </section>

        <footer className="mt-20 break-inside-avoid">
          <div className="grid grid-cols-2 gap-24 text-xs">
            <p className="border-t border-black pt-1.5">{t('invoice.customerSigns')}</p>
            <p className="border-t border-black pt-1.5 text-right">{t('invoice.shopSigns')}</p>
          </div>
          {footer ? <p className="mt-8 text-center text-xs text-balance">{footer}</p> : null}
        </footer>
      </div>
    </Portal.Root>
  );
}
