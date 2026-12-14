'use client';

import { RefreshCw } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

/**
 * Shown when a screen cannot load, most often because the API is restarting
 * (a deploy, or a code change in development). The person stays signed in;
 * trying again loads the screen as soon as the API answers.
 */
export default function ErrorScreen({ retry }: { error: unknown; retry: () => void }) {
  const t = useTranslations('errorScreen');
  const [trying, setTrying] = useState(false);

  return (
    <main className="flex min-h-dvh items-center justify-center px-4 pb-20">
      <Card className="w-full max-w-md p-6 sm:p-8">
        <h1 className="text-xl font-semibold tracking-tight">{t('title')}</h1>
        <p className="mt-2 text-muted-foreground">{t('body')}</p>
        <Button
          variant="primary"
          className="mt-6 min-w-24"
          disabled={trying}
          onClick={() => {
            setTrying(true);
            retry();
            // Enabled again if the screen still cannot load.
            setTimeout(() => setTrying(false), 1500);
          }}
          autoFocus
        >
          <RefreshCw aria-hidden />
          {trying ? t('trying') : t('retry')}
        </Button>
      </Card>
    </main>
  );
}
