'use client';

import { PAYMENT_METHODS, cleanAmount, shopToday } from '@bag-erp/shared';
import { Banknote } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { FormError } from '@/components/ui/form-error';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { browserApi } from '@/lib/browser-api';
import { explain } from './explain';

/** Today in the shop's calendar, not UTC: after midnight in Dhaka, UTC is still yesterday. */
const today = () => shopToday();

/** Records money paid to a supplier. */
export function PaymentButton({ supplierId, owed }: { supplierId: string; owed: string | null }) {
  const t = useTranslations();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? '').trim();
    setPending(true);
    setFailure(null);
    try {
      const { data, error } = await browserApi.POST('/api/v1/supplier-payments', {
        body: {
          supplierId,
          amount: cleanAmount(text('amount')),
          method: text('method') as (typeof PAYMENT_METHODS)[number],
          reference: text('reference') || null,
          paidOn: text('paidOn') || today(),
          note: text('note') || null,
        },
      });
      if (data) {
        setOpen(false);
        router.refresh();
        return;
      }
      setFailure(explain(t, error));
    } catch {
      setFailure(t('errors.UNEXPECTED'));
    }
    setPending(false);
  }

  return (
    <>
      <Button variant="primary" onClick={() => setOpen(true)}>
        <Banknote aria-hidden />
        {t('purchasing.recordPayment')}
      </Button>
      <Dialog
        open={open}
        onOpenChange={(next) => !pending && setOpen(next)}
        title={t('purchasing.recordPayment')}
        footer={
          <>
            <Button onClick={() => setOpen(false)} disabled={pending}>
              {t('common.cancel')}
            </Button>
            <Button variant="primary" type="submit" form="payment-form" disabled={pending}>
              {pending ? t('common.saving') : t('purchasing.pay')}
            </Button>
          </>
        }
      >
        <form id="payment-form" onSubmit={submit} className="space-y-3.5 p-4" noValidate>
          {failure ? <FormError>{failure}</FormError> : null}
          <div className="grid gap-3.5 sm:grid-cols-2">
            <Field
              label={t('purchasing.amount')}
              name="amount"
              inputMode="decimal"
              defaultValue={owed && !owed.startsWith('-') && owed !== '0.00' ? owed : ''}
              required
              autoFocus
            />
            <Field
              label={t('purchasing.paidOn')}
              name="paidOn"
              type="date"
              defaultValue={today()}
              max={today()}
            />
          </div>
          <div className="grid gap-3.5 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="block">{t('purchasing.method')}</span>
              <Select name="method" defaultValue="CASH">
                {PAYMENT_METHODS.map((method) => (
                  <option key={method} value={method}>
                    {t(`purchasing.methods.${method}`)}
                  </option>
                ))}
              </Select>
            </label>
            <Field
              label={t('purchasing.reference')}
              hint={t('purchasing.referenceHint')}
              name="reference"
              maxLength={100}
            />
          </div>
          <label className="block space-y-1">
            <span className="block">{t('purchasing.note')}</span>
            <Textarea name="note" maxLength={500} rows={2} />
          </label>
        </form>
      </Dialog>
    </>
  );
}
