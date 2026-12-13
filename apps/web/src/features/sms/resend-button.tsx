'use client';

import { RotateCw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { FormError } from '@/components/ui/form-error';
import { explain } from '@/features/purchasing/explain';
import { browserApi } from '@/lib/browser-api';

/** Sends the same text again, as a new message, and opens it. */
export function ResendButton({ id }: { id: string }) {
  const t = useTranslations();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  async function resend() {
    setPending(true);
    setFailure(null);
    try {
      const { data, error } = await browserApi.POST('/api/v1/sms/messages/{id}/resend', {
        params: { path: { id } },
      });
      if (data) {
        router.push(`/sms/${data.id}`);
        return;
      }
      setFailure(explain(t, error));
    } catch {
      setFailure(t('errors.UNEXPECTED'));
    }
    setPending(false);
  }

  return (
    <span className="flex flex-col items-end gap-2">
      <Button onClick={resend} disabled={pending} className="min-w-24">
        <RotateCw aria-hidden />
        {pending ? t('sms.resending') : t('sms.resend')}
      </Button>
      {failure ? <FormError>{failure}</FormError> : null}
    </span>
  );
}
