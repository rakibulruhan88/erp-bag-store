'use client';

import { toLatinDigits } from '@bag-erp/shared';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { FormError } from '@/components/ui/form-error';
import { Textarea } from '@/components/ui/textarea';
import { explain } from '@/features/purchasing/explain';
import { browserApi } from '@/lib/browser-api';

/**
 * Voids a sale made by mistake. Someone who may not do it alone (the seller,
 * or a cashier) has a manager type their username and PIN in the same dialog.
 */
export function VoidSaleButton({
  saleId,
  number,
  needsManager,
}: {
  saleId: string;
  number: string;
  needsManager: boolean;
}) {
  const t = useTranslations();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [username, setUsername] = useState('');
  const [pin, setPin] = useState('');
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  function reset(next: boolean) {
    setOpen(next);
    setFailure(null);
    if (!next) {
      setReason('');
      setUsername('');
      setPin('');
    }
  }

  async function submit() {
    if (reason.trim() === '') {
      setFailure(t('salesList.voidReason'));
      return;
    }
    if (needsManager && (username.trim() === '' || !/^\d{4,6}$/.test(pin))) {
      setFailure(t('salesList.voidNeedsManager'));
      return;
    }
    setPending(true);
    setFailure(null);
    const { error } = await browserApi.POST('/api/v1/sales/{id}/void', {
      params: { path: { id: saleId } },
      body: {
        reason: reason.trim(),
        approval: needsManager ? { username: username.trim(), pin } : null,
      },
    });
    setPending(false);
    if (error) {
      setFailure(explain(t, error));
      return;
    }
    reset(false);
    router.refresh();
  }

  return (
    <>
      <Button onClick={() => setOpen(true)}>{t('salesList.voidSale')}</Button>
      <Dialog
        open={open}
        onOpenChange={reset}
        title={t('salesList.voidTitle', { number })}
        footer={
          <>
            <Button onClick={() => reset(false)}>{t('salesList.keepSale')}</Button>
            <Button
              variant="danger"
              className="min-w-24"
              disabled={pending}
              onClick={() => void submit()}
            >
              {pending ? t('salesList.voiding') : t('salesList.voidConfirm')}
            </Button>
          </>
        }
      >
        <form
          className="space-y-3 p-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <p className="text-muted-foreground">{t('salesList.voidBody')}</p>
          {failure ? <FormError>{failure}</FormError> : null}
          <label className="block space-y-1">
            <span className="block text-control">{t('salesList.voidReason')}</span>
            <Textarea
              value={reason}
              maxLength={500}
              onChange={(event) => setReason(event.target.value)}
              className="min-h-16"
            />
          </label>
          {needsManager ? (
            <>
              <p className="text-xs text-muted-foreground">{t('salesList.voidNeedsManager')}</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field
                  label={t('salesList.managerUsername')}
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                />
                <Field
                  label={t('salesList.managerPin')}
                  type="password"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={6}
                  value={pin}
                  onChange={(event) => setPin(toLatinDigits(event.target.value).replace(/\D/g, ''))}
                  className="tracking-widest"
                />
              </div>
            </>
          ) : null}
          <button type="submit" hidden />
        </form>
      </Dialog>
    </>
  );
}
