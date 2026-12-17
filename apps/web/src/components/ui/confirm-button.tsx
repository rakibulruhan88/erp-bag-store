'use client';

import type { VariantProps } from 'class-variance-authority';
import { useTranslations } from 'next-intl';
import { AlertDialog } from 'radix-ui';
import { useState } from 'react';
import { Button, type buttonVariants } from './button';
import { FormError } from './form-error';

/**
 * A button for an action worth a second thought. It opens a dialog that says
 * what will happen in plain words; the action runs only on confirming.
 * `onConfirm` resolves an error message to show, or nothing on success.
 */
export function ConfirmButton({
  label,
  title,
  description,
  confirmLabel,
  danger = false,
  variant = 'secondary',
  size,
  className,
  onConfirm,
}: {
  label: string;
  title: string;
  description: string;
  confirmLabel?: string;
  danger?: boolean;
  variant?: VariantProps<typeof buttonVariants>['variant'];
  size?: VariantProps<typeof buttonVariants>['size'];
  /** For the button that opens the dialog. */
  className?: string;
  onConfirm: () => Promise<string | void>;
}) {
  const t = useTranslations('common');
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setPending(true);
    setError(null);
    const failure = await onConfirm();
    setPending(false);
    if (failure) {
      setError(failure);
    } else {
      setOpen(false);
    }
  }

  return (
    <AlertDialog.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setError(null);
      }}
    >
      <AlertDialog.Trigger asChild>
        <Button variant={variant} size={size} className={className}>
          {label}
        </Button>
      </AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-50 bg-black/40 data-[state=open]:animate-fade-in" />
        <AlertDialog.Content className="fixed top-1/2 left-1/2 z-50 w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-xl bg-surface p-5 shadow-overlay data-[state=open]:animate-fade-in max-md:inset-x-0 max-md:top-auto max-md:bottom-0 max-md:w-full max-md:max-w-none max-md:translate-none max-md:rounded-t-2xl max-md:rounded-b-none max-md:data-[state=open]:animate-sheet-in max-md:pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <AlertDialog.Title className="text-base font-semibold">{title}</AlertDialog.Title>
          <AlertDialog.Description className="mt-1.5 text-muted-foreground">
            {description}
          </AlertDialog.Description>
          {error ? (
            <div className="mt-3">
              <FormError>{error}</FormError>
            </div>
          ) : null}
          <div className="mt-5 flex justify-end gap-2 max-md:*:grow">
            <AlertDialog.Cancel asChild>
              <Button disabled={pending}>{t('cancel')}</Button>
            </AlertDialog.Cancel>
            <Button variant={danger ? 'danger' : 'primary'} disabled={pending} onClick={confirm}>
              {pending ? t('working') : (confirmLabel ?? label)}
            </Button>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
