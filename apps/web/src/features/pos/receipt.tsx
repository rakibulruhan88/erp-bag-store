'use client';

import type { Sale } from '@bag-erp/shared';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { Portal } from 'radix-ui';
import { PrintedLogo } from '@/components/brand';
import { formatMoney, formatNumber } from '@/lib/format';
import { showsDue } from './customer-due';

export interface ReceiptBusiness {
  name: string;
  phone: string;
  address: string;
}

/**
 * The customer's receipt on an 80 mm roll. Rendered for paper only: on screen
 * it is never seen, and `window.print()` prints it alone.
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

  return (
    <Portal.Root className="print-root">
      <style>{`@page { size: 80mm auto; margin: 4mm 3mm; } @media print { html, body { background: #fff; } }`}</style>
      <div className="w-full text-xs leading-snug text-black">
        <div className="text-center">
          <PrintedLogo className="mx-auto mb-1 h-12 max-w-40 grayscale" />
          <p className="text-sm font-semibold">{business.name || t('app.name')}</p>
          {business.address ? <p>{business.address}</p> : null}
          {business.phone ? <p className="tabular-nums">{business.phone}</p> : null}
        </div>
        <div className="mt-2 flex justify-between border-t border-dashed border-black pt-1.5 tabular-nums">
          <span lang="en">{sale.number}</span>
          <span>
            {format.dateTime(new Date(sale.createdAt), { dateStyle: 'short', timeStyle: 'short' })}
          </span>
        </div>
        <p>
          {t('receipt.cashier')}: {sale.cashier?.fullName ?? '—'}
        </p>
        {sale.customer ? (
          <p>
            {t('receipt.customer')}: {sale.customer.name}
          </p>
        ) : null}
        <table className="mt-1.5 w-full border-t border-dashed border-black">
          <tbody>
            {sale.lines.map((line) => (
              <tr key={line.variantId} className="align-top">
                <td className="py-1 pr-2">
                  {line.productName}
                  {line.variantLabel ? <span className="block">{line.variantLabel}</span> : null}
                  <span className="block tabular-nums">
                    {formatNumber(line.quantity, locale)} × {money(line.unitPrice)}
                  </span>
                  {Number(line.promoDiscount) > 0 ? (
                    <span className="block tabular-nums">
                      {line.promotion} −{money(line.promoDiscount)}
                    </span>
                  ) : null}
                </td>
                <td className="py-1 text-right whitespace-nowrap tabular-nums">
                  {money(line.total)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <dl className="space-y-0.5 border-t border-dashed border-black pt-1.5 tabular-nums">
          {Number(sale.promoDiscount) > 0 ? (
            <Row term={t('pos.promotions')} value={`−${money(sale.promoDiscount)}`} />
          ) : null}
          {Number(discount) > 0 ? (
            <Row term={t('pos.discount')} value={`−${money(discount)}`} />
          ) : null}
          <Row term={t('pos.total')} value={money(sale.total)} strong />
          {sale.payments.map((payment) => (
            <Row
              key={payment.method}
              term={t(`pos.methods.${payment.method}`)}
              value={money(payment.amount)}
            />
          ))}
          {sale.cashTendered ? (
            <Row term={t('pos.cashReceived')} value={money(sale.cashTendered)} />
          ) : null}
          {Number(sale.change) > 0 ? (
            <Row term={t('pos.change')} value={money(sale.change)} />
          ) : null}
        </dl>
        {showsDue(sale.customerDue) ? (
          <dl className="mt-1.5 space-y-0.5 border-t border-dashed border-black pt-1.5 tabular-nums">
            <Row term={t('receipt.previousDue')} value={money(sale.customerDue.before)} />
            <Row term={t('receipt.dueThisBill')} value={money(sale.customerDue.thisBill)} />
            <Row term={t('receipt.dueNow')} value={money(sale.customerDue.after)} strong />
          </dl>
        ) : null}
        <div className="mt-2 border-t border-dashed border-black pt-1.5 text-center">
          {footer ? <p>{footer}</p> : null}
          <p className="mt-1">{t('receipt.thanks')}</p>
        </div>
      </div>
    </Portal.Root>
  );
}

function Row({ term, value, strong = false }: { term: string; value: string; strong?: boolean }) {
  return (
    <div className={strong ? 'flex justify-between text-sm font-semibold' : 'flex justify-between'}>
      <dt>{term}</dt>
      <dd>{value}</dd>
    </div>
  );
}
