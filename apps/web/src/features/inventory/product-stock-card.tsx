import type { ProductStock } from '@bag-erp/shared';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { Card } from '@/components/ui/card';
import { formatNumber } from '@/lib/format';

/** How many of a product, all variants together, are at each location. */
export function ProductStockCard({
  stock,
  productCode,
}: {
  stock: ProductStock;
  productCode: string;
}) {
  const t = useTranslations('stock');
  const locale = useLocale();
  const at = (locationId: string) =>
    stock.variants.reduce((sum, variant) => sum + (variant.quantities[locationId] ?? 0), 0);
  const total = stock.variants.reduce((sum, variant) => sum + variant.total, 0);

  return (
    <Card className="space-y-2.5 p-4">
      <h2 className="text-sm font-semibold">{t('productCardTitle')}</h2>
      {total === 0 ? (
        <p className="text-muted-foreground">{t('productCardEmpty')}</p>
      ) : (
        <dl className="divide-y divide-border">
          {stock.locations.map((location) => (
            <div key={location.id} className="flex justify-between gap-3 py-1.5">
              <dt className="truncate">{location.name}</dt>
              <dd
                className={
                  at(location.id) === 0 ? 'text-muted-foreground tabular-nums' : 'tabular-nums'
                }
              >
                {formatNumber(at(location.id), locale)}
              </dd>
            </div>
          ))}
          <div className="flex justify-between gap-3 py-1.5 font-semibold">
            <dt>{t('total')}</dt>
            <dd className="tabular-nums">{formatNumber(total, locale)}</dd>
          </div>
        </dl>
      )}
      <Link
        href={`/inventory?search=${encodeURIComponent(productCode)}`}
        className="inline-block text-link hover:underline"
      >
        {t('productCardLink')}
      </Link>
    </Card>
  );
}
