'use client';

import { Eye, EyeOff } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, useState, type ComponentProps, type KeyboardEvent } from 'react';
import { cn } from '@/lib/cn';
import { Input } from './input';

const ICON =
  'absolute inset-0 transition-[opacity,scale,filter] duration-200 ease-standard [&_svg]:size-4';

/**
 * A labelled password input with a button to show what was typed, and a
 * warning while Caps Lock is on. Showing keeps the cursor and the value; it
 * never leaves the field shown after the form is sent, because the browser
 * reads `type` again only on the next render.
 */
export function PasswordField({
  label,
  hint,
  className,
  onKeyDown,
  onBlur,
  ...inputProps
}: { label: string; hint?: string } & Omit<ComponentProps<typeof Input>, 'type'>) {
  const t = useTranslations('auth');
  const id = useId();
  const hintId = `${id}-hint`;
  const capsId = `${id}-caps`;
  const [shown, setShown] = useState(false);
  const [capsLock, setCapsLock] = useState(false);

  function watchCapsLock(event: KeyboardEvent<HTMLInputElement>) {
    setCapsLock(event.getModifierState('CapsLock'));
    onKeyDown?.(event);
  }

  const describedBy = [hint ? hintId : null, capsLock ? capsId : null].filter(Boolean).join(' ');

  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-control">
        {label}
      </label>
      <div className="relative">
        <Input
          id={id}
          type={shown ? 'text' : 'password'}
          aria-describedby={describedBy || undefined}
          autoCapitalize="none"
          spellCheck={false}
          className={cn('pr-10', className)}
          onKeyDown={watchCapsLock}
          onBlur={(event) => {
            setCapsLock(false);
            onBlur?.(event);
          }}
          {...inputProps}
        />
        <button
          type="button"
          aria-label={shown ? t('hidePassword') : t('showPassword')}
          aria-pressed={shown}
          aria-controls={id}
          title={shown ? t('hidePassword') : t('showPassword')}
          onClick={() => setShown((value) => !value)}
          className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-md text-muted-foreground transition-colors duration-150 ease-standard hover:text-foreground"
        >
          <span className="relative size-4">
            <span
              className={cn(
                ICON,
                shown ? 'blur-xs scale-25 opacity-0' : 'blur-none scale-100 opacity-100',
              )}
            >
              <Eye aria-hidden />
            </span>
            <span
              className={cn(
                ICON,
                shown ? 'blur-none scale-100 opacity-100' : 'blur-xs scale-25 opacity-0',
              )}
            >
              <EyeOff aria-hidden />
            </span>
          </span>
        </button>
      </div>
      {capsLock ? (
        <p id={capsId} className="text-xs text-warning">
          {t('capsLockOn')}
        </p>
      ) : null}
      {hint ? (
        <p id={hintId} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
