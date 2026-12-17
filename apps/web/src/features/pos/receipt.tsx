'use client';

import type { Sale } from '@bag-erp/shared';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { Barcode } from '@/features/labels/barcode';
import { formatMoney, formatNumber } from '@/lib/format';
import { showsDue } from './customer-due';
import { PaperRow, Roll, RollHead, TotalTag, VoidMark, type ReceiptBusiness } from './paper';

export type { ReceiptBusiness } from './paper';

/**
 * The customer's receipt on an 80 mm roll. Rendered for paper only: on screen
 * it is never seen, and `window.print()` prints it alone. The bars at the foot
 * are the sale's number, so a return starts with a scan.
 */
export function ReceiptPrint({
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
  const cut = Number(sale.promoDiscount) > 0 || Number(discount) > 0;
  const pieces = sale.lines.reduce((sum, line) => sum + line.quantity, 0);

  return (
    <Roll>
      <RollHead business={business} />
      {sale.voided ? (
        <div className="text-center">
          <VoidMark>{t('salesList.voided')}</VoidMark>
        </div>
      ) : null}
      <dl className="mt-3 border-y border-black py-1.5">
        <PaperRow term={t('receipt.receiptNo')} value={sale.number} />
        <PaperRow
          term={t('invoice.date')}
          value={format.dateTime(new Date(sale.createdAt), {
            dateStyle: 'medium',
            timeStyle: 'short',
          })}
        />
        <PaperRow term={t('receipt.cashier')} value={sale.cashier?.fullName ?? '—'} />
        {sale.customer ? (
          <PaperRow term={t('receipt.customer')} value={sale.customer.name} />
        ) : null}
      </dl>
      <ul className="divide-y divide-dashed divide-black/50">
        {sale.lines.map((line) => (
          <li key={line.saleLineId} className="py-2 break-inside-avoid">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-sm leading-tight font-medium">{line.productName}</span>
              <span className="text-sm font-medium whitespace-nowrap tabular-nums">
                {money(line.total)}
              </span>
            </div>
            {line.variantLabel ? <p>{line.variantLabel}</p> : null}
            <p className="tabular-nums">
              {formatNumber(line.quantity, locale)} × {money(line.unitPrice)}
            </p>
            {Number(line.promoDiscount) > 0 ? (
              <p className="tabular-nums">
                {line.promotion} −{money(line.promoDiscount)}
              </p>
            ) : null}
            {Number(line.discount) > 0 ? (
              <p className="tabular-nums">
                {t('pos.discount')} −{money(line.discount)}
              </p>
            ) : null}
          </li>
        ))}
      </ul>
      <dl className="space-y-0.5 border-t border-black pt-1.5">
        <PaperRow
          term={t('receipt.pieces', { count: pieces })}
          value={cut ? money(sale.gross) : ''}
        />
        {Number(sale.promoDiscount) > 0 ? (
          <PaperRow term={t('pos.promotions')} value={`−${money(sale.promoDiscount)}`} />
        ) : null}
        {Number(discount) > 0 ? (
          <PaperRow term={t('pos.discount')} value={`−${money(discount)}`} />
        ) : null}
      </dl>
      <TotalTag label={t('pos.total')} value={money(sale.total)} className="my-2" />
      <dl className="space-y-0.5">
        {sale.payments.map((payment, index) => (
          <PaperRow
            key={index}
            term={t(`pos.methods.${payment.method}`)}
            value={money(payment.amount)}
          />
        ))}
        {sale.cashTendered ? (
          <PaperRow term={t('pos.cashReceived')} value={money(sale.cashTendered)} />
        ) : null}
        {Number(sale.change) > 0 ? (
          <PaperRow term={t('pos.change')} value={money(sale.change)} strong />
        ) : null}
      </dl>
      {showsDue(sale.customerDue) ? (
        <dl className="mt-2 space-y-0.5 border-t border-black pt-1.5">
          <PaperRow term={t('receipt.previousDue')} value={money(sale.customerDue.before)} />
          <PaperRow term={t('receipt.dueThisBill')} value={money(sale.customerDue.thisBill)} />
          <PaperRow term={t('receipt.dueNow')} value={money(sale.customerDue.after)} strong />
        </dl>
      ) : null}
      <footer className="mt-3 border-t border-black pt-2 text-center break-inside-avoid">
        {footer ? <p className="text-balance">{footer}</p> : null}
        <p className="mt-1 font-medium">{t('receipt.thanks')}</p>
        <Barcode value={sale.number} className="mx-auto mt-2.5 h-9 w-48" />
        <p lang="en" className="mt-0.5 tabular-nums">
          {sale.number}
        </p>
      </footer>
    </Roll>
  );
}
