import { REPORT_RANGES, shopToday } from '@bag-erp/shared';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { Button } from '@/components/ui/button';
import { FilterForm } from '@/components/ui/filter-form';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { cn } from '@/lib/cn';
import type { Period } from './period';

/**
 * One row above everything it scopes: preset periods first, then typed dates
 * and the location. Every chart and figure below reads the same period.
 */
export async function PeriodFilter({
  path,
  period,
  locations,
  locationId,
}: {
  path: string;
  period: Period;
  locations: Array<{ id: string; name: string }>;
  locationId?: string;
}) {
  const t = await getTranslations('reports');
  const hrefFor = (range: string) => {
    const query = new URLSearchParams({ range });
    if (locationId) query.set('locationId', locationId);
    return `${path}?${query.toString()}`;
  };
  return (
    <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-3 max-md:*:w-full">
      <nav
        aria-label={t('period')}
        className="flex flex-wrap rounded-md bg-surface p-0.5 shadow-card"
      >
        {REPORT_RANGES.map((range) => (
          <Link
            key={range}
            href={hrefFor(range)}
            aria-current={period.range === range ? 'page' : undefined}
            className={cn(
              'rounded-sm px-2.5 py-2 text-center text-control font-medium whitespace-nowrap max-md:grow md:py-1.5 transition-colors duration-150 ease-standard',
              period.range === range
                ? 'bg-surface-muted text-foreground shadow-card'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {t(`ranges.${range}`)}
          </Link>
        ))}
      </nav>
      <FilterForm action={path}>
        <Input
          type="date"
          name="from"
          defaultValue={period.from}
          max={shopToday()}
          aria-label={t('from')}
          className="w-36"
        />
        <span className="self-center text-muted-foreground max-md:hidden">–</span>
        <Input
          type="date"
          name="to"
          defaultValue={period.to}
          max={shopToday()}
          aria-label={t('to')}
          className="w-36"
        />
        {locations.length > 1 ? (
          <Select
            name="locationId"
            defaultValue={locationId ?? ''}
            aria-label={t('location')}
            className="w-44"
          >
            <option value="">{t('allLocations')}</option>
            {locations.map((place) => (
              <option key={place.id} value={place.id}>
                {place.name}
              </option>
            ))}
          </Select>
        ) : null}
        <Button type="submit">{t('apply')}</Button>
      </FilterForm>
    </div>
  );
}
