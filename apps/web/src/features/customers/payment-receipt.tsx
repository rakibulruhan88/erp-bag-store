'use client';

import type { CustomerPayment } from '@bag-erp/shared';
import { Printer } from 'lucide-react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { PaperRow, Roll, RollHead, TotalTag, type ReceiptBusiness } from '@/features/pos/paper';
import { browserApi } from '@/lib/browser-api';
import { formatMoney } from '@/lib/format';

/**
 * Prints the 80 mm receipt for money a customer paid toward what they owe:
 * what they owed before, what they paid, and what is left. Given the payment,
 * or only its id (a row of the customer's ledger), which it then fetches.
 */
export function PrintPaymentButton({
  payment,
  paymentId,
  business,
  compact = false,
}: {
  payment?: CustomerPayment;
  paymentId?: string;
  business: ReceiptBusiness;
  compact?: boolean;
}) {
  const t = useTranslations('customers');
  const [printing, setPrinting] = useState<CustomerPayment | null>(null);
  const [busy, setBusy] = useState(false);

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

  async function print() {
    if (payment) {
      setPrinting(payment);
      return;
    }
    if (!paymentId) {
      return;
    }
    setBusy(true);
    const { data } = await browserApi.GET('/api/v1/customers/payments/{paymentId}', {
      params: { path: { paymentId } },
    });
    setBusy(false);
    if (data) {
      setPrinting(data);
    }
  }

  return (
    <>
      {compact ? (
        <button
          type="button"
          onClick={() => void print()}
          disabled={busy}
          className="text-xs font-normal text-link hover:underline disabled:opacity-50"
        >
          {t('receiptShort')}
        </button>
      ) : (
        <Button onClick={() => void print()} disabled={busy}>
          <Printer aria-hidden />
          {t('printReceipt')}
        </Button>
      )}
      {printing ? <PaymentReceiptPrint payment={printing} business={business} /> : null}
    </>
  );
}

function PaymentReceiptPrint({
  payment,
  business,
}: {
  payment: CustomerPayment;
  business: ReceiptBusiness;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const format = useFormatter();
  const money = (value: string) => formatMoney(value, locale);

  return (
    <Roll>
      <RollHead business={business} title={t('receipt.paymentTitle')} />
      <dl className="mt-3 border-y border-black py-1.5">
        <PaperRow term={t('receipt.receiptNo')} value={payment.number} />
        <PaperRow
          term={t('invoice.date')}
          value={format.dateTime(new Date(payment.at), {
            dateStyle: 'medium',
            timeStyle: 'short',
          })}
        />
        <PaperRow term={t('receipt.customer')} value={payment.customer.name} />
        <PaperRow term="" value={payment.customer.code} />
        <PaperRow term={t('receipt.receivedBy')} value={payment.receivedBy?.fullName ?? '—'} />
      </dl>
      <TotalTag
        label={`${t('receipt.paid')} (${t(`pos.methods.${payment.method}`)})`}
        value={money(payment.amount)}
        className="my-2.5"
      />
      <dl className="space-y-0.5">
        {payment.reference ? (
          <PaperRow term={t('customers.reference')} value={payment.reference} />
        ) : null}
        <PaperRow term={t('receipt.previousDue')} value={money(payment.balanceBefore)} />
        <PaperRow term={t('receipt.dueNow')} value={money(payment.balanceAfter)} strong />
      </dl>
      <p className="mt-3 border-t border-black pt-2 text-center font-medium">
        {t('receipt.thanks')}
      </p>
    </Roll>
  );
}
