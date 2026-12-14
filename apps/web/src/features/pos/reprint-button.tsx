'use client';

import type { Sale } from '@bag-erp/shared';
import { FileText, Printer, Truck } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { ChallanPrint } from './challan';
import { InvoicePrint } from './invoice';
import { ReceiptPrint, type ReceiptBusiness } from './receipt';

type Paper = 'receipt' | 'invoice' | 'challan';

/**
 * Prints a past sale again: the counter's 80 mm receipt, an A4 invoice, or
 * for a customer's order an A4 delivery challan without prices.
 * Only the chosen one is on the page when printing, so they never print together.
 */
export function ReprintButton({
  sale,
  business,
  footer,
}: {
  sale: Sale;
  business: ReceiptBusiness;
  footer: string;
}) {
  const t = useTranslations('salesList');
  const [paper, setPaper] = useState<Paper>('receipt');
  const [printing, setPrinting] = useState<Paper | null>(null);

  useEffect(() => {
    if (printing === null) {
      return;
    }
    const timer = setTimeout(() => {
      window.print();
      setPrinting(null);
    }, 50);
    return () => clearTimeout(timer);
  }, [printing]);

  const print = (choice: Paper) => {
    setPaper(choice);
    setPrinting(choice);
  };

  return (
    <span className="flex flex-wrap gap-2">
      {sale.customer ? (
        <Button onClick={() => print('challan')}>
          <Truck aria-hidden />
          {t('printChallan')}
        </Button>
      ) : null}
      <Button onClick={() => print('invoice')}>
        <FileText aria-hidden />
        {t('printInvoice')}
      </Button>
      <Button onClick={() => print('receipt')}>
        <Printer aria-hidden />
        {t('reprint')}
      </Button>
      {paper === 'challan' ? (
        <ChallanPrint sale={sale} business={business} />
      ) : paper === 'invoice' ? (
        <InvoicePrint sale={sale} business={business} footer={footer} />
      ) : (
        <ReceiptPrint sale={sale} business={business} footer={footer} />
      )}
    </span>
  );
}
