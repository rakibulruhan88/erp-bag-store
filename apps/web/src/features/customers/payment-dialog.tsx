'use client';

import { MONEY_METHODS, isZeroMoney, type CustomerPayment, cleanAmount } from '@bag-erp/shared';
import { Banknote, CircleCheck } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { FormError } from '@/components/ui/form-error';
import { Select } from '@/components/ui/select';
import { browserApi } from '@/lib/browser-api';
import { cn } from '@/lib/cn';
import { formatMoney } from '@/lib/format';
import { explain } from '@/features/purchasing/explain';
import type { ReceiptBusiness } from '@/features/pos/receipt';
import { PrintPaymentButton } from './payment-receipt';

type Method = (typeof MONEY_METHODS)[number];
interface Place {
  id: string;
  code: string;
  name: string;
}

/** Takes money a customer pays toward what they owe, at one of the user's stores. */
export function TakePaymentButton({
  customerId,
  name,
  owed,
  stores,
  business,
}: {
  customerId: string;
  name: string;
  owed: string;
  stores: Place[];
  /** For the printed receipt. */
  business: ReceiptBusiness;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [method, setMethod] = useState<Method>('CASH');
  const [amount, setAmount] = useState('');
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState<CustomerPayment | null>(null);
  // One key per payment being entered: a double click or a retry records it once.
  const [key, setKey] = useState(() => crypto.randomUUID());

  function show(next: boolean) {
    if (pending) {
      return;
    }
    setOpen(next);
    if (next) {
      setMethod('CASH');
      setAmount('');
      setFailure(null);
      setDone(null);
      setKey(crypto.randomUUID());
    } else if (done) {
      router.refresh();
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (field: string) => String(form.get(field) ?? '').trim();
    setPending(true);
    setFailure(null);
    try {
      const { data, error } = await browserApi.POST('/api/v1/customers/{id}/payments', {
        params: { path: { id: customerId } },
        body: {
          idempotencyKey: key,
          locationId: text('locationId'),
          method,
          amount: cleanAmount(amount),
          reference: text('reference') || null,
          note: null,
        },
      });
      if (data) {
        setDone(data);
      } else {
        setFailure(explain(t, error));
      }
    } catch {
      setFailure(t('errors.UNEXPECTED'));
    }
    setPending(false);
  }

  const money = (value: string) => formatMoney(value, locale);
  const title = t('customers.takePaymentTitle', { name });

  return (
    <>
      <Button variant="primary" onClick={() => show(true)} disabled={stores.length === 0}>
        <Banknote aria-hidden />
        {t('customers.takePayment')}
      </Button>
      <Dialog
        open={open}
        onOpenChange={show}
        title={title}
        footer={
          done ? (
            <>
              <PrintPaymentButton payment={done} business={business} />
              <Button variant="primary" onClick={() => show(false)} autoFocus>
                {t('common.done')}
              </Button>
            </>
          ) : (
            <>
              <Button onClick={() => show(false)} disabled={pending}>
                {t('common.cancel')}
              </Button>
              <Button
                variant="primary"
                type="submit"
                form="customer-payment-form"
                disabled={pending}
                className="min-w-24"
              >
                {pending ? t('customers.taking') : t('customers.takePayment')}
              </Button>
            </>
          )
        }
      >
        {done ? (
          <div className="flex flex-col items-center px-6 py-8 text-center">
            <CircleCheck className="size-8 text-success" aria-hidden />
            <p className="mt-3 font-semibold">{t('customers.taken', { number: done.number })}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{money(done.amount)}</p>
            <p className="mt-1 text-muted-foreground">
              {isZeroMoney(done.balanceAfter)
                ? t('customers.paidOff')
                : t('customers.stillOwes', { amount: money(done.balanceAfter) })}
            </p>
          </div>
        ) : (
          <form id="customer-payment-form" onSubmit={submit} className="space-y-3.5 p-4" noValidate>
            {failure ? <FormError>{failure}</FormError> : null}
            <div className="flex items-baseline justify-between gap-3 rounded-md bg-surface-muted px-3 py-2">
              <span className="text-muted-foreground">{t('customers.owesNow')}</span>
              <span className="font-semibold tabular-nums">{money(owed)}</span>
            </div>
            <div className="space-y-1">
              <span className="block text-control">{t('customers.method')}</span>
              <div role="radiogroup" className="flex flex-wrap gap-1.5">
                {MONEY_METHODS.map((option) => (
                  <button
                    key={option}
                    type="button"
                    role="radio"
                    aria-checked={option === method}
                    onClick={() => setMethod(option)}
                    className={cn(
                      'h-11 rounded-md px-3 text-control md:h-9 font-medium',
                      'transition-colors duration-150 ease-standard',
                      option === method
                        ? 'bg-accent text-accent-foreground'
                        : 'bg-surface-muted text-foreground hover:bg-surface-hover',
                    )}
                  >
                    {t(`pos.methods.${option}`)}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <Field
                  label={t('customers.amount')}
                  name="amount"
                  inputMode="decimal"
                  lang="en"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  autoComplete="off"
                  required
                />
              </div>
              <Button type="button" onClick={() => setAmount(owed)}>
                {t('customers.payAll')}
              </Button>
            </div>
            <div className="grid gap-3.5 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="block text-control">{t('customers.store')}</span>
                <Select name="locationId" defaultValue={stores[0]?.id}>
                  {stores.map((store) => (
                    <option key={store.id} value={store.id}>
                      {store.name}
                    </option>
                  ))}
                </Select>
              </label>
              {method === 'CASH' ? null : (
                <Field
                  label={t('customers.reference')}
                  hint={t('customers.referenceHint')}
                  name="reference"
                  lang="en"
                  maxLength={60}
                  autoComplete="off"
                />
              )}
            </div>
            {method === 'CASH' ? (
              <p className="text-xs text-muted-foreground">{t('customers.cashGoesToDrawer')}</p>
            ) : null}
          </form>
        )}
      </Dialog>
    </>
  );
}
