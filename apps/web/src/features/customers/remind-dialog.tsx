'use client';

import { countSegments, type SmsMessage } from '@bag-erp/shared';
import { CircleCheck, CircleX, MessageSquareText } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { FormError } from '@/components/ui/form-error';
import { Textarea } from '@/components/ui/textarea';
import { explain } from '@/features/purchasing/explain';
import { browserApi } from '@/lib/browser-api';

/**
 * Reminds a customer of what they owe by SMS: the reminder text is filled in
 * from the template and read before sending. Only someone who manages SMS may
 * change it (the API sends the template for everyone else).
 */
export function RemindButton({
  customerId,
  name,
  phone,
  mayEdit,
}: {
  customerId: string;
  name: string;
  phone: string;
  mayEdit: boolean;
}) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState('');
  const [loading, setLoading] = useState(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [done, setDone] = useState<SmsMessage | null>(null);
  const length = countSegments(body);

  async function show(next: boolean) {
    if (pending) {
      return;
    }
    setOpen(next);
    if (!next) {
      return;
    }
    setDone(null);
    setFailure(null);
    setLoading(true);
    try {
      const { data, error } = await browserApi.GET('/api/v1/customers/{id}/reminder', {
        params: { path: { id: customerId } },
      });
      if (data) {
        setBody(data.body);
      } else {
        setFailure(explain(t, error));
      }
    } catch {
      setFailure(t('errors.UNEXPECTED'));
    }
    setLoading(false);
  }

  async function send() {
    setPending(true);
    setFailure(null);
    try {
      const { data, error } = await browserApi.POST('/api/v1/customers/{id}/reminder', {
        params: { path: { id: customerId } },
        body: { body: mayEdit ? body.trim() : null },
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

  const failed = done !== null && (done.status === 'FAILED' || done.status === 'SKIPPED');

  return (
    <>
      <Button onClick={() => void show(true)}>
        <MessageSquareText aria-hidden />
        {t('sms.remind')}
      </Button>
      <Dialog
        open={open}
        onOpenChange={(next) => void show(next)}
        title={t('sms.remindTitle', { name })}
        footer={
          done ? (
            <Button variant="primary" onClick={() => setOpen(false)} autoFocus>
              {t('common.done')}
            </Button>
          ) : (
            <>
              <Button onClick={() => setOpen(false)} disabled={pending}>
                {t('common.cancel')}
              </Button>
              <Button
                variant="primary"
                onClick={() => void send()}
                disabled={pending || loading || !body.trim()}
                className="min-w-24"
              >
                {pending ? t('sms.sending') : t('sms.send')}
              </Button>
            </>
          )
        }
      >
        {done ? (
          <div className="flex flex-col items-center px-6 py-8 text-center">
            {failed ? (
              <CircleX className="size-8 text-danger" aria-hidden />
            ) : (
              <CircleCheck className="size-8 text-success" aria-hidden />
            )}
            <p className="mt-3 font-semibold">{t(`sms.sentResult.${done.status}`)}</p>
            {done.error ? <p className="mt-1 text-muted-foreground">{done.error}</p> : null}
            <p lang="en" className="mt-1 text-muted-foreground tabular-nums">
              {done.phone}
            </p>
          </div>
        ) : (
          <div className="space-y-2 p-4">
            {failure ? <FormError>{failure}</FormError> : null}
            <p className="text-muted-foreground">
              {mayEdit ? t('sms.remindHint', { phone }) : t('sms.remindFixedHint', { phone })}
            </p>
            <Textarea
              rows={4}
              maxLength={480}
              value={body}
              disabled={loading}
              readOnly={!mayEdit}
              aria-label={t('sms.message')}
              onChange={(change) => setBody(change.target.value)}
            />
            <p className="text-xs text-muted-foreground tabular-nums">
              {t('sms.length', { characters: length.characters, segments: length.segments })}
              {' · '}
              {length.encoding === 'UNICODE' ? t('sms.unicode') : t('sms.gsm')}
            </p>
          </div>
        )}
      </Dialog>
    </>
  );
}
