'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';

/**
 * While a page has work that is not saved, leaving it asks first: a click on
 * any link inside the app (the menu, a back arrow, "Print labels") opens a
 * question, and closing or reloading the tab gets the browser's own warning.
 * Render the returned element anywhere in the page.
 */
export function useLeaveGuard(dirty: boolean): ReactNode {
  const t = useTranslations('common');
  const router = useRouter();
  const [target, setTarget] = useState<string | null>(null);

  useEffect(() => {
    if (!dirty) {
      return;
    }
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    // Captured on the document, before Next.js's own link handling sees the click.
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) {
        return;
      }
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!(link instanceof HTMLAnchorElement) || link.target === '_blank') {
        return;
      }
      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin || url.href === window.location.href) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      setTarget(`${url.pathname}${url.search}${url.hash}`);
    };
    window.addEventListener('beforeunload', warn);
    document.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('beforeunload', warn);
      document.removeEventListener('click', onClick, true);
    };
  }, [dirty]);

  return (
    <Dialog
      open={target !== null}
      onOpenChange={(open) => !open && setTarget(null)}
      title={t('leaveTitle')}
      footer={
        <>
          <Button onClick={() => setTarget(null)} autoFocus>
            {t('stay')}
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              const href = target;
              setTarget(null);
              if (href) {
                router.push(href);
              }
            }}
          >
            {t('leaveAnyway')}
          </Button>
        </>
      }
    >
      <p className="p-4 text-muted-foreground">{t('leaveBody')}</p>
    </Dialog>
  );
}
