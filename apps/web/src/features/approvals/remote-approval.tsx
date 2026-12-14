'use client';

import { APPROVAL_MINUTES, approvalRequestSchema, type ApprovalRequest } from '@bag-erp/shared';
import { CircleCheck, CircleX, LoaderCircle, Send } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { FormError } from '@/components/ui/form-error';
import { explain } from '@/features/purchasing/explain';
import { browserApi } from '@/lib/browser-api';

/** How often the counter asks whether the admin has answered. */
const POLL_MS = 2000;

type Send = () => Promise<{ data?: unknown; error?: unknown }>;

/**
 * Asks a manager who is elsewhere to approve, then waits for their answer.
 * `send` creates the request for exactly what is on screen; once it is
 * approved, `onApproved` gets the request's id and the approver's name.
 */
export function RemoteApproval({
  send,
  onApproved,
}: {
  send: Send;
  onApproved: (requestId: string, approverName: string) => void;
}) {
  const t = useTranslations();
  const [request, setRequest] = useState<ApprovalRequest | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const answered = useRef(false);

  // While waiting, read the request again until it is decided or runs out.
  useEffect(() => {
    if (!request || request.status !== 'PENDING') {
      return;
    }
    const timer = window.setInterval(async () => {
      const { data } = await browserApi.GET('/api/v1/approval-requests/{id}', {
        params: { path: { id: request.id } },
      });
      if (data) {
        setRequest(data);
      }
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [request]);

  useEffect(() => {
    if (request?.status === 'APPROVED' && !answered.current) {
      answered.current = true;
      onApproved(request.id, request.decidedBy?.fullName ?? '');
    }
  }, [request, onApproved]);

  async function ask() {
    setBusy(true);
    setFailure(null);
    answered.current = false;
    try {
      const { data, error } = await send();
      const parsed = approvalRequestSchema.safeParse(data);
      if (parsed.success) {
        setRequest(parsed.data);
      } else {
        setFailure(explain(t, error));
      }
    } catch {
      setFailure(t('errors.UNEXPECTED'));
    }
    setBusy(false);
  }

  async function withdraw() {
    if (request) {
      await browserApi.POST('/api/v1/approval-requests/{id}/cancel', {
        params: { path: { id: request.id } },
      });
    }
    setRequest(null);
  }

  const status = request?.status;
  return (
    <div className="space-y-2 rounded-md bg-surface-muted p-3">
      {failure ? <FormError>{failure}</FormError> : null}
      {status === 'PENDING' ? (
        <div className="flex items-center gap-3">
          <LoaderCircle
            className="size-5 shrink-0 animate-spin text-muted-foreground"
            aria-hidden
          />
          <div className="min-w-0 flex-1" aria-live="polite">
            <p className="font-medium">{t('approvals.waiting')}</p>
            <p className="text-xs text-muted-foreground">
              {t('approvals.waitingHint', { minutes: APPROVAL_MINUTES })}
            </p>
          </div>
          <Button onClick={() => void withdraw()}>{t('approvals.withdraw')}</Button>
        </div>
      ) : status === 'APPROVED' ? (
        <p className="flex items-center gap-2 font-medium text-success" aria-live="polite">
          <CircleCheck className="size-5" aria-hidden />
          {t('approvals.approvedBy', { name: request?.decidedBy?.fullName ?? '' })}
        </p>
      ) : (
        <>
          {status === 'DECLINED' || status === 'EXPIRED' ? (
            <div className="flex items-start gap-2" aria-live="polite">
              <CircleX className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden />
              <div>
                <p className="font-medium">
                  {status === 'DECLINED'
                    ? t('approvals.declinedBy', { name: request?.decidedBy?.fullName ?? '' })
                    : t('approvals.expired')}
                </p>
                {request?.note ? <p className="text-muted-foreground">{request.note}</p> : null}
              </div>
            </div>
          ) : (
            <p className="text-muted-foreground">{t('approvals.askHint')}</p>
          )}
          <Button variant="primary" onClick={() => void ask()} disabled={busy} className="min-w-24">
            <Send aria-hidden />
            {busy
              ? t('approvals.asking')
              : request
                ? t('approvals.askAgain')
                : t('approvals.askAdmin')}
          </Button>
        </>
      )}
    </div>
  );
}
