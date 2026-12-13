import Link from 'next/link';
import { cn } from '@/lib/cn';

export interface RankedBar {
  key: string;
  name: string;
  /** A second, quieter line under the name: a code or a count. */
  detail?: string;
  /** The number the bar is drawn to. */
  value: number;
  /** The value as printed at the bar's end. */
  display: string;
  href?: string;
}

/**
 * Ranked horizontal bars, largest first, all one hue: the parts compared on
 * one baseline. Every value is printed at its bar's end, so nothing waits on
 * a hover. Thin bars, rounded at the data end, square at the baseline.
 */
export function RankedBars({
  rows,
  empty,
  label,
}: {
  rows: RankedBar[];
  empty: string;
  /** What the list shows, for screen readers. */
  label: string;
}) {
  if (rows.length === 0) {
    return <p className="py-6 text-center text-muted-foreground">{empty}</p>;
  }
  const largest = Math.max(...rows.map((row) => row.value), 0);
  return (
    <ul aria-label={label} className="space-y-3">
      {rows.map((row) => {
        const share = largest > 0 ? Math.max(0, row.value) / largest : 0;
        const name = row.href ? (
          <Link href={row.href} className="truncate hover:underline">
            {row.name}
          </Link>
        ) : (
          <span className="truncate">{row.name}</span>
        );
        return (
          <li key={row.key} className="space-y-1">
            <div className="flex items-baseline gap-3">
              <span className="flex min-w-0 flex-1 flex-col">
                {name}
                {row.detail ? (
                  <span className="truncate text-xs text-muted-foreground tabular-nums">
                    {row.detail}
                  </span>
                ) : null}
              </span>
              <span className="font-medium whitespace-nowrap tabular-nums">{row.display}</span>
            </div>
            <div className="h-2 rounded-r-sm bg-surface-muted" aria-hidden>
              <div
                className={cn('h-full rounded-r-sm bg-chart-1', share === 0 && 'hidden')}
                style={{ width: `${Math.max(share * 100, 1)}%` }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
