'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { FormError } from '@/components/ui/form-error';
import { Textarea } from '@/components/ui/textarea';

/**
 * Voids a document after asking why. Nothing is deleted: the reason and who
 * gave it stay on the document and in the audit log.
 */
export function VoidButton({
  label,
  title,
  description,
  dismissLabel,
  onVoid,
}: {
  label: string;
  title: string;
  description: string;
  /** The button that closes the dialog unchanged; "Cancel" unless that would read oddly. */
  dismissLabel?: string;
  /** Resolves an error message to show, or nothing on success. */
  onVoid: (reason: string) => Promise<string | void>;
}) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit() {
    if (reason.trim().length < 3) {
      setFailure(t('purchasing.reasonRequired'));
      return;
    }
    setPending(true);
    setFailure(null);
    const error = await onVoid(reason.trim());
    setPending(false);
    if (error) {
      setFailure(error);
    } else {
      setOpen(false);
      setReason('');
    }
  }

  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        {label}
      </Button>
      <Dialog
        open={open}
        onOpenChange={(next) => !pending && setOpen(next)}
        title={title}
        footer={
          <>
            <Button onClick={() => setOpen(false)} disabled={pending}>
              {dismissLabel ?? t('common.cancel')}
            </Button>
            <Button variant="danger" onClick={() => void submit()} disabled={pending}>
              {pending ? t('common.working') : label}
            </Button>
          </>
        }
      >
        <div className="space-y-3 p-4">
          <p>{description}</p>
          {failure ? <FormError>{failure}</FormError> : null}
          <label className="block space-y-1">
            <span className="block">{t('purchasing.voidReason')}</span>
            <Textarea
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              maxLength={500}
              rows={3}
              autoFocus
            />
          </label>
        </div>
      </Dialog>
    </>
  );
}
