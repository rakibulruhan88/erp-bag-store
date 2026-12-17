import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return (
    <input
      className={cn(
        'h-11 w-full rounded-md border border-border-strong/70 bg-surface px-3 text-base md:h-9 md:text-control',
        'transition-colors duration-150 ease-standard placeholder:text-muted-foreground',
        'hover:border-border-strong focus-visible:border-focus focus-visible:outline-offset-0',
        'disabled:cursor-not-allowed disabled:opacity-60',
        'aria-invalid:border-danger',
        className,
      )}
      {...props}
    />
  );
}
