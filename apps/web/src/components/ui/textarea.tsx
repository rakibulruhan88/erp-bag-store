import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return (
    <textarea
      className={cn(
        'min-h-20 w-full rounded-md border border-border-strong bg-surface px-3 py-1.5 text-control',
        'transition-colors duration-150 ease-standard placeholder:text-muted-foreground',
        'hover:bg-surface-hover focus-visible:border-focus focus-visible:outline-offset-0',
        'disabled:cursor-not-allowed disabled:opacity-60',
        className,
      )}
      {...props}
    />
  );
}
