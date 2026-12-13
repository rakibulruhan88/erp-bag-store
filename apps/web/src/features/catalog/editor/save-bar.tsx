'use client';

import { TriangleAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Portal } from 'radix-ui';
import { Button } from '@/components/ui/button';

/**
 * Takes the place of the top bar while a page has changes that are not
 * saved, so the two things that can be done about them are always in reach.
 */
export function SaveBar({
  message,
  saving,
  onDiscard,
  onSave,
}: {
  message: string;
  saving: boolean;
  onDiscard: () => void;
  onSave: () => void;
}) {
  const t = useTranslations();

  // Rendered at the top of the document: inside the page it would be placed
  // relative to the page's own animated container, not the window.
  return (
    <Portal.Root>
      <div
        role="region"
        aria-label={message}
        className="fixed inset-x-0 top-0 z-[45] flex h-14 animate-enter items-center gap-2 bg-topbar px-4 text-topbar-foreground"
      >
        <TriangleAlert className="size-4 shrink-0" aria-hidden />
        <p className="min-w-0 flex-1 truncate font-medium">{message}</p>
        <Button variant="topbar" onClick={onDiscard} disabled={saving}>
          {t('products.discard')}
        </Button>
        <Button
          variant="topbar"
          className="bg-topbar-foreground text-topbar hover:bg-topbar-foreground/85"
          onClick={onSave}
          disabled={saving}
        >
          {saving ? t('common.saving') : t('common.save')}
        </Button>
      </div>
    </Portal.Root>
  );
}
