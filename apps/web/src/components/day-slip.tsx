import type { ReactNode } from 'react';
import { LocationDot } from '@/components/location-dot';

export interface SlipLine {
  id: string;
  name: string;
  detail: string;
  amount: string;
}

/**
 * Today's sales printed the way the counter prints them: a paper slip with
 * one line per place, what came off, and the total at the foot. It stays
 * paper in the dark theme too.
 */
export function DaySlip({
  shop,
  date,
  lines,
  empty,
  extras,
  totalLabel,
  total,
  note,
  action,
}: {
  shop: string;
  date: string;
  lines: SlipLine[];
  /** Said in place of the lines while nothing is sold. */
  empty: string;
  /** Returns, credit: shown only when there are any. */
  extras: Array<{ label: string; amount: string }>;
  totalLabel: string;
  total: string;
  note: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="slip-shadow">
      <section aria-label={totalLabel} className="slip-edge bg-paper px-5 pt-6 pb-9 text-paper-ink">
        <header className="text-center">
          <p className="truncate text-base font-semibold">{shop}</p>
          <p className="text-paper-muted">{date}</p>
        </header>
        <div className="mt-4 border-y border-dashed border-paper-line py-3.5">
          {lines.length > 0 ? (
            <ul className="space-y-2.5">
              {lines.map((line) => (
                <li key={line.id} className="flex items-baseline gap-2.5">
                  <LocationDot locationId={line.id} className="self-center" />
                  <span className="min-w-0 flex-1">
                    <span className="truncate">{line.name}</span>{' '}
                    <span className="text-xs whitespace-nowrap text-paper-muted">
                      {line.detail}
                    </span>
                  </span>
                  <span className="tabular-nums">{line.amount}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-2 text-center text-paper-muted">{empty}</p>
          )}
        </div>
        {extras.length > 0 ? (
          <dl className="space-y-1.5 pt-3.5 text-paper-muted">
            {extras.map((extra) => (
              <div key={extra.label} className="flex justify-between gap-3">
                <dt>{extra.label}</dt>
                <dd className="tabular-nums">{extra.amount}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        <div className="mt-3.5 flex items-baseline justify-between gap-3">
          <p>{totalLabel}</p>
          <p className="text-4xl font-semibold tabular-nums">{total}</p>
        </div>
        <div className="mt-1 text-right text-xs text-paper-muted">{note}</div>
        {action ? <div className="mt-5">{action}</div> : null}
      </section>
    </div>
  );
}
