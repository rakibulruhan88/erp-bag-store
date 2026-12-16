'use client';

import type { CustomerPayment } from '@bag-erp/shared';
import { Printer } from 'lucide-react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { Portal } from 'radix-ui';
import { useEffect, useState } from 'react';
import { PrintedLogo } from '@/components/brand';
import { Button } from '@/components/ui/button';
import type { ReceiptBusiness } from '@/features/pos/receipt';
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
    <Portal.Root className="print-root">
      <style>{`@page { size: 80mm auto; margin: 4mm 3mm; } @media print { html, body { background: #fff; } }`}</style>
      <div className="w-full text-xs leading-snug text-black">
        <div className="text-center">
          <PrintedLogo className="mx-auto mb-1 h-12 max-w-40 grayscale" />
          <p className="text-sm font-semibold">{business.name || t('app.name')}</p>
          {business.address ? <p>{business.address}</p> : null}
          {business.phone ? <p className="tabular-nums">{business.phone}</p> : null}
          <p className="mt-1.5 font-semibold">{t('receipt.paymentTitle')}</p>
        </div>
        <div className="mt-2 flex justify-between border-t border-dashed border-black pt-1.5 tabular-nums">
          <span lang="en">{payment.number}</span>
          <span>
            {format.dateTime(new Date(payment.at), { dateStyle: 'short', timeStyle: 'short' })}
          </span>
        </div>
        <p>
          {t('receipt.customer')}: {payment.customer.name}{' '}
          <span lang="en" className="tabular-nums">
            ({payment.customer.code})
          </span>
        </p>
        <dl className="mt-1.5 space-y-0.5 border-t border-dashed border-black pt-1.5 tabular-nums">
          <Row term={t('receipt.previousDue')} value={money(payment.balanceBefore)} />
          <Row
            term={`${t('receipt.paid')} (${t(`pos.methods.${payment.method}`)})`}
            value={`−${money(payment.amount)}`}
          />
          {payment.reference ? (
            <Row term={t('customers.reference')} value={payment.reference} />
          ) : null}
          <Row term={t('receipt.dueNow')} value={money(payment.balanceAfter)} strong />
        </dl>
        <div className="mt-2 border-t border-dashed border-black pt-1.5 text-center">
          <p>
            {t('receipt.receivedBy')}: {payment.receivedBy?.fullName ?? '—'}
          </p>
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
