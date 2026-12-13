'use client';

import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Dialog as RadixDialog } from 'radix-ui';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { Button } from './button';

/**
 * A window over the page: a titled header with a close button, a body that
 * scrolls, and an optional footer for its actions. Closing it by Escape, the
 * close button or a click outside all mean "cancel".
 */
export function Dialog({
  open,
  onOpenChange,
  title,
  footer,
  className,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  footer?: ReactNode;
  /** Sets the width; the default suits a short form. */
  className?: string;
  children: ReactNode;
}) {
  const t = useTranslations('common');

  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-50 bg-black/40 data-[state=open]:animate-fade-in" />
        <RadixDialog.Content
          aria-describedby={undefined}
          // A dialog with a form opens with the cursor in its first box,
          // not on the close button.
          onOpenAutoFocus={(event) => {
            const field =
              event.currentTarget instanceof HTMLElement
                ? event.currentTarget.querySelector<HTMLElement>(
                    'input:not([type=hidden]):not([disabled]), textarea:not([disabled])',
                  )
                : null;
            if (field) {
              event.preventDefault();
              field.focus();
            }
          }}
          className={cn(
            'fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-lg bg-surface shadow-overlay data-[state=open]:animate-fade-in',
            className,
          )}
        >
          <div className="flex items-center justify-between gap-3 border-b border-border bg-surface-muted py-2 pr-2 pl-4">
            <RadixDialog.Title className="truncate text-sm font-semibold">
              {title}
            </RadixDialog.Title>
            <RadixDialog.Close asChild>
              <Button variant="ghost" size="icon" aria-label={t('close')}>
                <X aria-hidden />
              </Button>
            </RadixDialog.Close>
          </div>
          <div className="flex min-h-0 flex-1 flex-col">{children}</div>
          {footer ? (
            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-4 py-3">
              {footer}
            </div>
          ) : null}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
