'use client';

import type { Sale } from '@bag-erp/shared';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { Portal } from 'radix-ui';
import { PrintedLogo } from '@/components/brand';
import { formatNumber } from '@/lib/format';
import type { ReceiptBusiness } from './receipt';

/**
 * A delivery challan on A4: what goes with the goods, without prices, signed
 * by whoever hands them over and whoever takes them. Paper only.
 */
export function ChallanPrint({ sale, business }: { sale: Sale; business: ReceiptBusiness }) {
  const t = useTranslations();
  const locale = useLocale();
  const format = useFormatter();
  const pieces = sale.lines.reduce((sum, line) => sum + line.quantity, 0);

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
            <p className="text-xl font-semibold">{t('challan.title')}</p>
            <p className="mt-1 tabular-nums">
              {t('challan.against')}: <span lang="en">{sale.number}</span>
            </p>
            <p className="tabular-nums">
              {t('invoice.date')}:{' '}
              {format.dateTime(new Date(sale.createdAt), { dateStyle: 'medium' })}
            </p>
            <p>
              {t('challan.from')}: {sale.location.name}
            </p>
          </div>
        </header>
        {sale.customer ? (
          <section className="mt-4">
            <p className="text-xs font-semibold">{t('challan.deliverTo')}</p>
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
              <th className="py-2 pr-2 font-semibold">{t('challan.code')}</th>
              <th className="py-2 text-right font-semibold">{t('pos.quantity')}</th>
            </tr>
          </thead>
          <tbody>
            {sale.lines.map((line, index) => (
              <tr key={line.variantId} className="border-b border-black/20 align-top">
                <td className="py-2 pr-2 tabular-nums">{formatNumber(index + 1, locale)}</td>
                <td className="py-2 pr-2">
                  {line.productName}
                  {line.variantLabel ? (
                    <span className="block text-xs">{line.variantLabel}</span>
                  ) : null}
                </td>
                <td lang="en" className="py-2 pr-2 whitespace-nowrap tabular-nums">
                  {line.sku}
                </td>
                <td className="py-2 text-right tabular-nums">
                  {formatNumber(line.quantity, locale)}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-black">
              <td colSpan={3} className="py-2 pr-2 font-semibold">
                {t('challan.totalPieces')}
              </td>
              <td className="py-2 text-right font-semibold tabular-nums">
                {formatNumber(pieces, locale)}
              </td>
            </tr>
          </tfoot>
        </table>
        <p className="mt-4 text-xs">{t('challan.checkNote')}</p>
        <footer className="mt-20 grid grid-cols-2 gap-16 text-xs">
          <p className="border-t border-black pt-1">{t('challan.deliveredBy')}</p>
          <p className="border-t border-black pt-1">{t('challan.receivedBy')}</p>
        </footer>
      </div>
    </Portal.Root>
  );
}
