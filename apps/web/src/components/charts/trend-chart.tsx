'use client';

import { Table2, ChartSpline } from 'lucide-react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { cn } from '@/lib/cn';
import { formatCompactMoney, formatMoney, formatNumber } from '@/lib/format';

export interface TrendPoint {
  /** YYYY-MM-DD in the shop's calendar. */
  date: string;
  value: string;
  /** The matching day of the period before; omitted when not compared. */
  previous?: string;
}

const HEIGHT = 240;

/**
 * Money over days: this period as a line with a light wash, the period before
 * as a thin grey line on the same axis. A crosshair finds the day; the tooltip
 * reads both. A table view carries every value without hovering.
 */
export function TrendChart({
  title,
  points,
  currentLabel,
  previousLabel,
  unit = 'money',
}: {
  title: string;
  points: TrendPoint[];
  currentLabel: string;
  previousLabel?: string;
  /** Taka (the default) or a plain count such as pieces. */
  unit?: 'money' | 'count';
}) {
  const t = useTranslations('charts');
  const locale = useLocale();
  const format = useFormatter();
  const [asTable, setAsTable] = useState(false);
  const tableId = useId();
  const compared = previousLabel !== undefined && points.some((point) => point.previous);
  const day = (date: string, long = false) =>
    format.dateTime(
      new Date(`${date}T12:00:00+06:00`),
      long ? { dateStyle: 'medium' } : { day: 'numeric', month: 'short' },
    );
  const data = points.map((point) => ({
    date: point.date,
    value: Number(point.value),
    previous: point.previous === undefined ? null : Number(point.previous),
  }));
  const byDate = new Map(points.map((point) => [point.date, point]));
  const show = (value: string) =>
    unit === 'money' ? formatMoney(value, locale) : formatNumber(Number(value), locale);
  const tick = (value: number) =>
    unit === 'money' ? formatCompactMoney(value, locale) : formatNumber(value, locale);

  return (
    <figure className="space-y-3">
      <figcaption className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="text-sm font-semibold">{title}</span>
        {compared ? (
          <span className="flex items-center gap-4 text-xs text-muted-foreground">
            <LineKey className="bg-chart-1" label={currentLabel} />
            <LineKey className="bg-chart-previous" label={previousLabel} />
          </span>
        ) : null}
        <button
          type="button"
          onClick={() => setAsTable((value) => !value)}
          aria-controls={tableId}
          aria-pressed={asTable}
          className="-my-2.5 ml-auto flex items-center gap-1.5 rounded-sm py-2.5 text-xs font-medium text-link transition-colors duration-150 hover:underline"
        >
          {asTable ? (
            <ChartSpline className="size-4" aria-hidden />
          ) : (
            <Table2 className="size-4" aria-hidden />
          )}
          {asTable ? t('showChart') : t('showTable')}
        </button>
      </figcaption>
      {asTable ? (
        <div id={tableId} className="max-h-72 overflow-auto rounded-md border border-border">
          <table className="w-full text-control">
            <thead className="sticky top-0 bg-surface-muted text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left font-medium">{t('date')}</th>
                <th className="px-3 py-2 text-right font-medium">{currentLabel}</th>
                {compared ? (
                  <th className="px-3 py-2 text-right font-medium">{previousLabel}</th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {points.map((point) => (
                <tr key={point.date} className="border-t border-border">
                  <td className="px-3 py-1.5 whitespace-nowrap">{day(point.date, true)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{show(point.value)}</td>
                  {compared ? (
                    <td className="px-3 py-1.5 text-right text-muted-foreground tabular-nums">
                      {show(point.previous ?? '0')}
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="text-xs" style={{ height: HEIGHT }}>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--chart-grid)" strokeWidth={1} />
              <XAxis
                dataKey="date"
                tickFormatter={(value: string) => day(value)}
                tickLine={false}
                axisLine={{ stroke: 'var(--chart-axis)' }}
                tick={{ fill: 'var(--muted-foreground)' }}
                minTickGap={24}
                tickMargin={8}
              />
              <YAxis
                tickFormatter={tick}
                tickLine={false}
                axisLine={false}
                tick={{ fill: 'var(--muted-foreground)' }}
                width={64}
                allowDecimals={false}
              />
              <Tooltip
                cursor={{ stroke: 'var(--chart-axis)', strokeWidth: 1 }}
                isAnimationActive={false}
                content={({ active, label }) => {
                  const point = typeof label === 'string' ? byDate.get(label) : undefined;
                  if (!active || !point) {
                    return null;
                  }
                  return (
                    <div className="min-w-44 rounded-md bg-surface px-3 py-2 text-control shadow-overlay">
                      <p className="mb-1.5 text-xs text-muted-foreground">
                        {day(point.date, true)}
                      </p>
                      <TooltipRow
                        keyClass="bg-chart-1"
                        value={show(point.value)}
                        label={currentLabel}
                      />
                      {compared ? (
                        <TooltipRow
                          keyClass="bg-chart-previous"
                          value={show(point.previous ?? '0')}
                          label={previousLabel ?? ''}
                        />
                      ) : null}
                    </div>
                  );
                }}
              />
              {compared ? (
                <Line
                  dataKey="previous"
                  stroke="var(--chart-previous)"
                  strokeWidth={1.5}
                  dot={false}
                  activeDot={false}
                  isAnimationActive={false}
                />
              ) : null}
              <Area
                dataKey="value"
                stroke="var(--chart-1)"
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
                fill="var(--chart-1)"
                fillOpacity={0.1}
                dot={false}
                activeDot={{
                  r: 4,
                  fill: 'var(--chart-1)',
                  stroke: 'var(--surface)',
                  strokeWidth: 2,
                }}
                isAnimationActive={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}
    </figure>
  );
}

function LineKey({ className, label }: { className: string; label?: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={cn('h-0.5 w-3 rounded-full', className)} aria-hidden />
      {label}
    </span>
  );
}

function TooltipRow({
  keyClass,
  value,
  label,
}: {
  keyClass: string;
  value: string;
  label: string;
}) {
  return (
    <p className="flex items-center gap-2">
      <span className={cn('h-0.5 w-3 shrink-0 rounded-full', keyClass)} aria-hidden />
      <span className="font-semibold tabular-nums">{value}</span>
      <span className="ml-auto pl-3 text-xs text-muted-foreground">{label}</span>
    </p>
  );
}
