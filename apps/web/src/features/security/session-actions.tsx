'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { browserApi } from '@/lib/browser-api';

export function SignOutSessionButton({ sessionId }: { sessionId: string }) {
  const t = useTranslations('security');
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <Button
      size="sm"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          await browserApi.DELETE('/api/v1/auth/sessions/{id}', {
            params: { path: { id: sessionId } },
          });
          router.refresh();
        })
      }
    >
      {t('signOutOne')}
    </Button>
  );
}

export function SignOutOthersButton() {
  const t = useTranslations('security');
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <Button
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          await browserApi.POST('/api/v1/auth/sessions/revoke-others');
          router.refresh();
        })
      }
    >
      {t('signOutOthers')}
    </Button>
  );
}
