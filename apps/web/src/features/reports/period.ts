import {
  daysIn,
  MAX_REPORT_DAYS,
  rangeDates,
  REPORT_RANGES,
  shopToday,
  type ReportRange,
} from '@bag-erp/shared';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export interface Period {
  from: string;
  to: string;
  /** The preset chosen, or `custom` for typed dates. */
  range: ReportRange | 'custom';
}

/**
 * The period a report page shows, from its address: typed dates when they
 * make a valid period, else a preset, else the last 30 days.
 */
export function periodOf(params: { range?: string; from?: string; to?: string }): Period {
  const today = shopToday();
  const { from, to } = params;
  if (
    from &&
    to &&
    DATE.test(from) &&
    DATE.test(to) &&
    from <= to &&
    to <= today &&
    daysIn(from, to) <= MAX_REPORT_DAYS
  ) {
    return { from, to, range: 'custom' };
  }
  const range = REPORT_RANGES.find((item) => item === params.range) ?? '30d';
  return { ...rangeDates(range, today), range };
}
