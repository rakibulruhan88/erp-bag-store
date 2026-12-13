'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { ConfirmButton } from '@/components/ui/confirm-button';
import { Dialog } from '@/components/ui/dialog';
import { FormError } from '@/components/ui/form-error';
import { Textarea } from '@/components/ui/textarea';
import { errorKeyOf } from '@/lib/api-error';
import { browserApi } from '@/lib/browser-api';

/** Approve or reject a pending adjustment. The API checks again who may. */
export function AdjustmentActions({ id }: { id: string }) {
  const t = useTranslations();
  const router = useRouter();
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState('');
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const explain = (error: unknown) => {
    const details = (error as { details?: string[] } | undefined)?.details ?? [];
    return [t(`errors.${errorKeyOf(error)}`), ...details].join(' ');
  };

  async function approve(): Promise<string | void> {
    try {
      const { data, error } = await browserApi.POST('/api/v1/inventory/adjustments/{id}/approve', {
        params: { path: { id } },
        body: { note: null },
      });
      if (data) {
        router.refresh();
        return;
      }
      return explain(error);
    } catch {
      return t('errors.UNEXPECTED');
    }
  }

  async function reject() {
    if (!note.trim()) {
      setFailure(t('errors.NOTE_REQUIRED'));
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      const { data, error } = await browserApi.POST('/api/v1/inventory/adjustments/{id}/reject', {
        params: { path: { id } },
        body: { note: note.trim() },
      });
      if (data) {
        setRejecting(false);
        router.refresh();
      } else {
        setFailure(explain(error));
      }
    } catch {
      setFailure(t('errors.UNEXPECTED'));
    }
    setPending(false);
  }

  return (
    <div className="flex flex-wrap gap-2">
      <Button onClick={() => setRejecting(true)}>{t('adjustments.reject')}</Button>
      <ConfirmButton
        variant="primary"
        label={t('adjustments.approve')}
        title={t('adjustments.approveTitle')}
        description={t('adjustments.approveBody')}
        onConfirm={approve}
      />
      <Dialog
        open={rejecting}
        onOpenChange={setRejecting}
        title={t('adjustments.rejectTitle')}
        footer={
          <>
            <Button onClick={() => setRejecting(false)} disabled={pending}>
              {t('common.cancel')}
            </Button>
            <Button variant="danger" onClick={() => void reject()} disabled={pending}>
              {pending ? t('common.working') : t('adjustments.reject')}
            </Button>
          </>
        }
      >
        <div className="space-y-3 p-4">
          {failure ? <FormError>{failure}</FormError> : null}
          <label className="block space-y-1">
            <span className="block">{t('adjustments.rejectNote')}</span>
            <Textarea
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={500}
              rows={3}
              autoFocus
            />
          </label>
        </div>
      </Dialog>
    </div>
  );
}
