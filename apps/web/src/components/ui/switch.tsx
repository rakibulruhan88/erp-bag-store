'use client';

import { Switch as RadixSwitch } from 'radix-ui';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

/** An on/off control, for a setting that takes effect when the page is saved. */
export function Switch({ className, ...props }: ComponentProps<typeof RadixSwitch.Root>) {
  return (
    <RadixSwitch.Root
      className={cn(
        'relative inline-flex h-7 w-12 md:h-6 md:w-10 shrink-0 cursor-pointer items-center rounded-full bg-border-strong',
        'transition-colors duration-150 ease-standard',
        'data-[state=checked]:bg-accent disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...props}
    >
      <RadixSwitch.Thumb className="block size-6 translate-x-0.5 md:size-5 rounded-full bg-surface shadow-card transition-transform duration-150 ease-standard data-[state=checked]:translate-x-5.5 md:data-[state=checked]:translate-x-4.5" />
    </RadixSwitch.Root>
  );
}
