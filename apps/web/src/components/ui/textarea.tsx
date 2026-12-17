import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return (
    <textarea
      className={cn(
        'min-h-20 w-full rounded-md border border-border-strong/70 bg-surface px-3 py-2 text-base md:text-control',
        'transition-colors duration-150 ease-standard placeholder:text-muted-foreground',
        'hover:border-border-strong focus-visible:border-focus focus-visible:outline-offset-0',
        'disabled:cursor-not-allowed disabled:opacity-60',
        className,
      )}
      {...props}
    />
  );
}
