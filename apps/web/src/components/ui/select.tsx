import { ChevronDown } from 'lucide-react';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

/** The browser's own select, styled: it works with a keyboard and on phones as is. */
export function Select({ className, children, ...props }: ComponentProps<'select'>) {
  return (
    <span className={cn('relative inline-block w-full', className)}>
      <select
        className={cn(
          'h-11 w-full appearance-none rounded-md border border-border-strong/70 bg-surface pr-8 pl-3 text-base md:h-9 md:text-control',
          'transition-colors duration-150 ease-standard hover:border-border-strong',
          'focus-visible:border-focus focus-visible:outline-offset-0',
          'disabled:cursor-not-allowed disabled:opacity-60',
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDown
        className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden
      />
    </span>
  );
}
