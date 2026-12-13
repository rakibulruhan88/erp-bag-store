'use client';

import { variantLabel, type Product, cleanAmount } from '@bag-erp/shared';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useImperativeHandle, useState, type Ref } from 'react';
import { Card } from '@/components/ui/card';
import { FormError } from '@/components/ui/form-error';
import { Input } from '@/components/ui/input';
import { explain } from '@/features/purchasing/explain';
import { browserApi } from '@/lib/browser-api';
import { formatMoney } from '@/lib/format';

const shown = (value: string | null) => (value === null ? '' : String(Number(value)));

/** What the product page needs to save or undo the lowest prices with its own Save bar. */
export interface MinPriceControls {
  /** `true` when every change was saved. */
  save: () => Promise<boolean>;
  reset: () => void;
}

const initialOf = (product: Product) =>
  Object.fromEntries(product.variants.map((variant) => [variant.id, shown(variant.minPrice)]));

/**
 * The lowest each item may be sold at without a manager's PIN: a rule for the
 * counter, recorded in the price history. Saved with the rest of the page by
 * the page's Save bar, which counts these as unsaved changes too.
 */
export function MinPriceCard({
  product,
  ref,
  onDirtyChange,
}: {
  product: Product;
  ref: Ref<MinPriceControls>;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const [values, setValues] = useState<Record<string, string>>(() => initialOf(product));
  const [failure, setFailure] = useState<string | null>(null);

  const changed = product.variants.filter(
    (variant) => cleanAmount(values[variant.id] ?? '') !== shown(variant.minPrice),
  );
  const dirty = changed.length > 0;

  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);

  async function save(): Promise<boolean> {
    setFailure(null);
    for (const variant of changed) {
      const text = cleanAmount(values[variant.id] ?? '');
      try {
        const { error, response } = await browserApi.PUT(
          '/api/v1/catalog/variants/{id}/min-price',
          {
            params: { path: { id: variant.id } },
            body: { minPrice: text === '' ? null : text, reason: null },
          },
        );
        if (!response.ok) {
          const name = variantLabel(variant) || variant.sku;
          setFailure(`${name}: ${explain(t, error)}`);
          router.refresh();
          return false;
        }
      } catch {
        setFailure(t('errors.UNEXPECTED'));
        return false;
      }
    }
    router.refresh();
    return true;
  }

  useImperativeHandle(ref, () => ({
    save,
    reset: () => {
      setValues(initialOf(product));
      setFailure(null);
    },
  }));

  return (
    <Card className="space-y-3 p-4">
      <div>
        <h2 className="text-sm font-semibold">{t('products.minTitle')}</h2>
        <p className="mt-1 text-muted-foreground">{t('products.minBody')}</p>
      </div>
      {failure ? <FormError>{failure}</FormError> : null}
      <ul className="space-y-2">
        {product.variants.map((variant) => {
          const label = variantLabel(variant) || t('stock.single');
          return (
            <li key={variant.id} className="flex items-center gap-3">
              <span className="min-w-0 flex-1">
                <span className="block truncate">{label}</span>
                <span className="block text-xs text-muted-foreground tabular-nums">
                  {formatMoney(variant.retailPrice, locale)}
                </span>
              </span>
              <Input
                inputMode="decimal"
                value={values[variant.id] ?? ''}
                placeholder="—"
                onChange={(event) =>
                  setValues((all) => ({ ...all, [variant.id]: event.target.value }))
                }
                aria-label={t('products.minOf', { name: label })}
                className="w-24 text-right tabular-nums"
              />
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-muted-foreground">{t('products.minSavedWithPage')}</p>
    </Card>
  );
}
