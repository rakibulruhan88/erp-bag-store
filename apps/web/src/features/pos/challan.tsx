'use client';

import type { Sale } from '@bag-erp/shared';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { Portal } from 'radix-ui';
import { formatNumber } from '@/lib/format';
import { A4, PaperRow, SheetHead, type ReceiptBusiness } from './paper';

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
      <style>{A4}</style>
      <div className="px-0.5 text-sm leading-snug text-black">
        <SheetHead
          business={business}
          title={t('challan.title')}
          voided={sale.voided ? t('salesList.voided') : null}
        />
        <section className="mt-7 grid grid-cols-2 gap-10 border-t-2 border-black pt-4">
          <div>
            {sale.customer ? (
              <>
                <p className="text-xs">{t('challan.deliverTo')}</p>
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
            <PaperRow term={t('challan.against')} value={sale.number} strong />
            <PaperRow
              term={t('invoice.date')}
              value={format.dateTime(new Date(sale.createdAt), { dateStyle: 'long' })}
            />
            <PaperRow term={t('challan.from')} value={sale.location.name} />
          </dl>
        </section>
        <table className="mt-7 w-full">
          <thead>
            <tr className="border-y border-black text-left text-xs">
              <th className="py-2.5 pr-2 font-medium">{t('invoice.sl')}</th>
              <th className="py-2.5 pr-2 font-medium">{t('pos.item')}</th>
              <th className="py-2.5 pr-2 font-medium">{t('challan.code')}</th>
              <th className="py-2.5 text-right font-medium">{t('pos.quantity')}</th>
            </tr>
          </thead>
          <tbody>
            {sale.lines.map((line, index) => (
              <tr
                key={line.saleLineId}
                className="border-b border-black/25 align-top break-inside-avoid"
              >
                <td className="py-2.5 pr-2 tabular-nums">{formatNumber(index + 1, locale)}</td>
                <td className="py-2.5 pr-2">
                  <span className="font-medium">{line.productName}</span>
                  {line.variantLabel ? (
                    <span className="block text-xs">{line.variantLabel}</span>
                  ) : null}
                </td>
                <td lang="en" className="py-2.5 pr-2 whitespace-nowrap tabular-nums">
                  {line.sku}
                </td>
                <td className="py-2.5 text-right tabular-nums">
                  {formatNumber(line.quantity, locale)}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-black">
              <td colSpan={3} className="py-2.5 pr-2 font-semibold">
                {t('challan.totalPieces')}
              </td>
              <td className="py-2.5 text-right font-semibold tabular-nums">
                {formatNumber(pieces, locale)}
              </td>
            </tr>
          </tfoot>
        </table>
        <p className="mt-4 text-xs">{t('challan.checkNote')}</p>
        <footer className="mt-20 grid grid-cols-2 gap-24 text-xs break-inside-avoid">
          <p className="border-t border-black pt-1">{t('challan.deliveredBy')}</p>
          <p className="border-t border-black pt-1">{t('challan.receivedBy')}</p>
        </footer>
      </div>
    </Portal.Root>
  );
}
