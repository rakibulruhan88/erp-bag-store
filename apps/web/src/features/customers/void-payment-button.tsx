'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { FormError } from '@/components/ui/form-error';
import { Textarea } from '@/components/ui/textarea';
import { explain } from '@/features/purchasing/explain';
import { browserApi } from '@/lib/browser-api';

/** Voids a payment taken by mistake, with a reason: what it paid off is owed again. */
export function VoidPaymentButton({
  paymentId,
  number,
  amount,
}: {
  paymentId: string;
  number: string;
  /** Already formatted for the sentence. */
  amount: string;
}) {
  const t = useTranslations();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  function toggle(next: boolean) {
    setOpen(next);
    setFailure(null);
    if (!next) {
      setReason('');
    }
  }

  async function submit() {
    if (reason.trim() === '') {
      setFailure(t('customers.voidReason'));
      return;
    }
    setPending(true);
    setFailure(null);
    const { error } = await browserApi.POST('/api/v1/customers/payments/{paymentId}/void', {
      params: { path: { paymentId } },
      body: { reason: reason.trim() },
    });
    setPending(false);
    if (error) {
      setFailure(explain(t, error));
      return;
    }
    toggle(false);
    router.refresh();
  }

  return (
    <>
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
        {t('customers.voidPayment')}
      </Button>
      <Dialog
        open={open}
        onOpenChange={toggle}
        title={t('customers.voidPaymentTitle', { number })}
        footer={
          <>
            <Button onClick={() => toggle(false)}>{t('customers.keepPayment')}</Button>
            <Button
              variant="danger"
              className="min-w-24"
              disabled={pending}
              onClick={() => void submit()}
            >
              {pending ? t('customers.voiding') : t('customers.voidConfirm')}
            </Button>
          </>
        }
      >
        <div className="space-y-3 p-4">
          <p className="text-muted-foreground">{t('customers.voidPaymentBody', { amount })}</p>
          {failure ? <FormError>{failure}</FormError> : null}
          <label className="block space-y-1">
            <span className="block text-control">{t('customers.voidReason')}</span>
            <Textarea
              value={reason}
              maxLength={500}
              autoFocus
              onChange={(event) => setReason(event.target.value)}
              className="min-h-16"
            />
          </label>
        </div>
      </Dialog>
    </>
  );
}
