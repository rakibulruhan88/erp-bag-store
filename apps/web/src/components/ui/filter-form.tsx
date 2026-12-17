'use client';

import Form from 'next/form';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/**
 * The controls above a list, kept in the address. Choosing from a list
 * applies at once; typed text and dates wait for the button or Enter.
 */
export function FilterForm({
  action,
  className,
  children,
}: {
  action: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Form
      action={action}
      scroll={false}
      className={cn('filter-row', className)}
      onChange={(event) => {
        if (event.target instanceof HTMLSelectElement) {
          event.currentTarget.requestSubmit();
        }
      }}
    >
      {children}
    </Form>
  );
}
