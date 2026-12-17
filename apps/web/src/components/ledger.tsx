import Link from 'next/link';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/**
 * A page of the shop's account book: ruled lines with what it is on the left
 * and the figure on the right, every figure in one column. No boxes; the
 * lines do the work.
 */
export function Ledger({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <h2 className="border-b-2 border-foreground pb-2 text-lg font-semibold">{title}</h2>
      <ul>{children}</ul>
    </section>
  );
}

export function LedgerRow({
  name,
  note,
  figure,
  change,
  href,
}: {
  name: ReactNode;
  note?: ReactNode;
  figure?: ReactNode;
  /** Percent against the period before, written with its sign. */
  change?: { value: number; label: string } | null;
  href?: string;
}) {
  const body = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block">{name}</span>
        {change ? (
          <span className="block text-xs text-muted-foreground">
            <span
              className={cn(
                'font-medium tabular-nums',
                change.value > 0 && 'text-success',
                change.value < 0 && 'text-danger',
              )}
            >
              {change.value > 0 ? '+' : change.value < 0 ? '−' : ''}
              {Math.abs(change.value)}%
            </span>{' '}
            {change.label}
          </span>
        ) : note ? (
          <span className="block text-xs text-muted-foreground">{note}</span>
        ) : null}
      </span>
      {figure !== undefined ? (
        <span className="text-xl font-semibold whitespace-nowrap tabular-nums">{figure}</span>
      ) : null}
    </>
  );
  const line = 'flex min-h-14 items-center gap-4 py-2.5';
  return (
    <li className="border-b border-border">
      {href ? (
        <Link
          href={href}
          className={cn(
            line,
            '-mx-2 rounded-sm px-2 transition-colors duration-150 ease-standard hover:bg-foreground/5 active:bg-foreground/5',
          )}
        >
          {body}
        </Link>
      ) : (
        <div className={line}>{body}</div>
      )}
    </li>
  );
}
