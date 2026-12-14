import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

/**
 * A table that, on a screen too narrow for it, slides sideways inside its
 * card instead of breaking the page: no scrollbar, a soft edge shadow where
 * more columns are (`slide-x` in globals.css).
 */
export function Table({ className, ...props }: ComponentProps<'table'>) {
  return (
    <div className="slide-x">
      <table className={cn('w-full text-left', className)} {...props} />
    </div>
  );
}

export function TableHead({ children }: { children: React.ReactNode }) {
  return (
    <thead>
      <tr className="border-y border-border bg-surface-muted text-xs text-muted-foreground first:border-t-0">
        {children}
      </tr>
    </thead>
  );
}

export function Th({ className, ...props }: ComponentProps<'th'>) {
  return (
    <th
      scope="col"
      className={cn('px-4 py-2 font-medium whitespace-nowrap', className)}
      {...props}
    />
  );
}

export function Tr({ className, ...props }: ComponentProps<'tr'>) {
  return <tr className={cn('border-b border-border last:border-b-0', className)} {...props} />;
}

export function Td({ className, ...props }: ComponentProps<'td'>) {
  return <td className={cn('px-4 py-2.5 align-top', className)} {...props} />;
}
