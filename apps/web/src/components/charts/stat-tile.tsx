import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { cn } from '@/lib/cn';

/**
 * A headline figure with its change against the period before. The change
 * carries an arrow and a sign, never colour alone; up is good unless
 * `upIsGood` says otherwise (returns, discounts).
 */
export function StatTile({
  label,
  value,
  change,
  compareLabel,
  upIsGood = true,
  hint,
  hero = false,
}: {
  label: string;
  value: string;
  /** Percent change; `null` when there is nothing to compare with. */
  change?: number | null;
  /** "vs yesterday", "vs the 30 days before". */
  compareLabel?: string;
  upIsGood?: boolean;
  /** A quiet line under the value; shown when there is no change to show. */
  hint?: string;
  hero?: boolean;
}) {
  const direction =
    change === undefined || change === null
      ? null
      : change > 0
        ? 'up'
        : change < 0
          ? 'down'
          : 'flat';
  const good = direction === 'flat' ? null : (direction === 'up') === upIsGood;
  const Icon = direction === 'up' ? ArrowUpRight : direction === 'down' ? ArrowDownRight : Minus;
  return (
    <div className="min-w-0 px-4 py-3.5">
      <p className="text-control text-muted-foreground">{label}</p>
      <p className={cn('mt-1 font-semibold tracking-tight', hero ? 'text-3xl' : 'text-xl')}>
        {value}
      </p>
      {direction ? (
        <p className="mt-1 flex items-center gap-1 text-xs">
          <span
            className={cn(
              'flex items-center gap-0.5 font-medium tabular-nums',
              good === null ? 'text-muted-foreground' : good ? 'text-success' : 'text-danger',
            )}
          >
            <Icon className="size-3.5" aria-hidden />
            {change !== null && change !== undefined && change > 0 ? '+' : ''}
            {change}%
          </span>
          {compareLabel ? <span className="text-muted-foreground">{compareLabel}</span> : null}
        </p>
      ) : hint ? (
        <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}
