'use client';

import { toLatinDigits, type SaleApproval } from '@bag-erp/shared';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { FormError } from '@/components/ui/form-error';
import { RemoteApproval } from '@/features/approvals/remote-approval';

/**
 * A manager's approval: asked of the admin wherever they are (the usual way
 * with one admin and a cashier per store), or a manager at the counter types
 * their username and PIN. Either is checked by the API when the sale is
 * completed; nothing is stored here.
 */
export function ApprovalDialog({
  onDone,
  send,
  reason,
}: {
  onDone: (approval: SaleApproval | null, approverName: string) => void;
  /** Sends the cart on screen as a request to a manager elsewhere. */
  send: () => Promise<{ data?: unknown; error?: unknown }>;
  /** What needs a manager: a big discount, an item below its lowest price, or credit past a limit. */
  reason: 'discount' | 'floor' | 'credit';
}) {
  const t = useTranslations('pos');
  const tCommon = useTranslations('common');
  const tSecurity = useTranslations('security');
  const [username, setUsername] = useState('');
  const [pin, setPin] = useState('');
  const [failure, setFailure] = useState<string | null>(null);

  function approve() {
    if (username.trim() === '') {
      setFailure(t('usernameMissing'));
      return;
    }
    if (!/^\d{4,6}$/.test(pin)) {
      setFailure(tSecurity('pinBad'));
      return;
    }
    onDone({ username: username.trim(), pin }, username.trim());
  }

  return (
    <Dialog
      open
      onOpenChange={(next) => !next && onDone(null, '')}
      title={t('approvalTitle')}
      footer={
        <>
          <Button onClick={() => onDone(null, '')}>{tCommon('cancel')}</Button>
          <Button variant="primary" className="min-w-24" onClick={approve}>
            {t('approve')}
          </Button>
        </>
      }
    >
      <form
        className="space-y-3 p-4"
        onSubmit={(event) => {
          event.preventDefault();
          approve();
        }}
      >
        <p className="text-muted-foreground">
          {reason === 'floor'
            ? t('approvalBodyFloor')
            : reason === 'credit'
              ? t('approvalBodyCredit')
              : t('approvalBody')}
        </p>
        <RemoteApproval send={send} onApproved={(requestId, name) => onDone({ requestId }, name)} />
        <p className="pt-1 text-xs font-medium text-muted-foreground">{t('orPin')}</p>
        {failure ? <FormError>{failure}</FormError> : null}
        <Field
          label={t('managerUsername')}
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
        />
        <Field
          label={t('pin')}
          type="password"
          inputMode="numeric"
          autoComplete="off"
          maxLength={6}
          value={pin}
          onChange={(event) => setPin(toLatinDigits(event.target.value).replace(/\D/g, ''))}
          className="tracking-widest"
        />
        <p className="text-xs text-muted-foreground">{t('approvalChecked')}</p>
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}
