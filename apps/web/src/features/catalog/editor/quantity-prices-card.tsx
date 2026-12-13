'use client';

import {
  isZeroMoney,
  MAX_PRICE_TIERS,
  readAmount,
  readCount,
  tierProblem,
  variantLabel,
  type Product,
} from '@bag-erp/shared';
import { Plus, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useImperativeHandle, useState, type Ref } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormError } from '@/components/ui/form-error';
import { Input } from '@/components/ui/input';
import { explain } from '@/features/purchasing/explain';
import { browserApi } from '@/lib/browser-api';
import { formatMoney } from '@/lib/format';

/** What the product page needs to save or undo the steps with its own Save bar. */
export interface QuantityPriceControls {
  /** The product as saved, or `null` when the steps could not be saved. */
  save: () => Promise<Product | null>;
  reset: () => void;
}

interface Row {
  key: string;
  quantity: string;
  price: string;
}

type Rows = Record<string, Row[]>;

const rowsOf = (product: Product): Rows =>
  Object.fromEntries(
    product.variants.map((variant) => [
      variant.id,
      variant.tiers.map((tier) => ({
        key: `${variant.id}-${tier.minQuantity}`,
        quantity: String(tier.minQuantity),
        price: String(Number(tier.price)),
      })),
    ]),
  );

/** The steps as the API takes them, or `null` while a box holds something unreadable. */
function tiersOf(rows: Row[]): Array<{ minQuantity: number; price: string }> | null {
  const tiers = rows
    .filter((row) => row.quantity.trim() !== '' || row.price.trim() !== '')
    .map((row) => ({ minQuantity: readCount(row.quantity), price: readAmount(row.price) }));
  return tiers.every(
    (tier) =>
      tier.minQuantity !== null &&
      tier.minQuantity >= 2 &&
      tier.price !== null &&
      !isZeroMoney(tier.price),
  )
    ? tiers.map((tier) => ({ minQuantity: tier.minQuantity ?? 0, price: tier.price ?? '0' }))
    : null;
}

const sameTiers = (rows: Row[], saved: Product['variants'][number]['tiers']) => {
  const tiers = tiersOf(rows);
  if (!tiers) {
    return false;
  }
  const sorted = [...tiers].sort((a, b) => a.minQuantity - b.minQuantity);
  return (
    sorted.length === saved.length &&
    sorted.every(
      (tier, index) =>
        tier.minQuantity === saved[index]?.minQuantity &&
        Number(tier.price) === Number(saved[index]?.price),
    )
  );
};

/**
 * Wholesale prices by quantity: from so many pieces, a lower price each.
 * Used only for wholesale customers; saved with the page by its Save bar.
 */
export function QuantityPricesCard({
  product,
  pendingPrices = [],
  ref,
  onDirtyChange,
}: {
  product: Product;
  /** Prices changed on the page but not saved yet: the steps are measured against them. */
  pendingPrices?: Array<{ variantId: string; retailPrice: string; wholesalePrice: string | null }>;
  ref: Ref<QuantityPriceControls>;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const [rows, setRows] = useState<Rows>(() => rowsOf(product));
  const [failure, setFailure] = useState<string | null>(null);

  const changed = product.variants.filter(
    (variant) => !sameTiers(rows[variant.id] ?? [], variant.tiers),
  );
  const dirty = changed.length > 0;

  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);

  const pricesOf = (variant: Product['variants'][number]) =>
    pendingPrices.find((change) => change.variantId === variant.id) ?? variant;

  const problemOf = (variant: Product['variants'][number]) => {
    const tiers = tiersOf(rows[variant.id] ?? []);
    if (!tiers) {
      return t('products.tiersUnreadable');
    }
    if (new Set(tiers.map((tier) => tier.minQuantity)).size !== tiers.length) {
      return t('products.tiersTwice');
    }
    const problem = tierProblem(pricesOf(variant), tiers);
    return problem ? t(`errors.${problem}`) : null;
  };

  async function save(): Promise<Product | null> {
    setFailure(null);
    const bad = changed.find((variant) => problemOf(variant) !== null);
    if (bad) {
      setFailure(`${variantLabel(bad) || bad.sku}: ${problemOf(bad) ?? ''}`);
      return null;
    }
    try {
      const { data, error } = await browserApi.PUT('/api/v1/catalog/products/{id}/tiers', {
        params: { path: { id: product.id } },
        body: {
          variants: changed.map((variant) => ({
            variantId: variant.id,
            tiers: tiersOf(rows[variant.id] ?? []) ?? [],
          })),
        },
      });
      if (!data) {
        setFailure(explain(t, error));
        return null;
      }
      router.refresh();
      return data;
    } catch {
      setFailure(t('errors.UNEXPECTED'));
      return null;
    }
  }

  useImperativeHandle(ref, () => ({
    save,
    reset: () => {
      setRows(rowsOf(product));
      setFailure(null);
    },
  }));

  const update = (variantId: string, change: (list: Row[]) => Row[]) =>
    setRows((all) => ({ ...all, [variantId]: change(all[variantId] ?? []) }));

  return (
    <Card className="space-y-3 p-4">
      <div>
        <h2 className="text-sm font-semibold">{t('products.tiersTitle')}</h2>
        <p className="mt-1 text-muted-foreground">{t('products.tiersBody')}</p>
      </div>
      {failure ? <FormError>{failure}</FormError> : null}
      <ul className="divide-y divide-border">
        {product.variants.map((variant) => {
          const label = variantLabel(variant) || t('stock.single');
          const list = rows[variant.id] ?? [];
          const prices = pricesOf(variant);
          const base = prices.wholesalePrice ?? prices.retailPrice;
          const problem = list.length > 0 && changed.includes(variant) ? problemOf(variant) : null;
          return (
            <li key={variant.id} className="space-y-2 py-3 first:pt-0 last:pb-0">
              <div className="flex items-baseline justify-between gap-3">
                <span className="truncate">{label}</span>
                <span className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                  {prices.wholesalePrice
                    ? t('products.tiersWholesale', { price: formatMoney(base, locale) })
                    : t('products.tiersRetail', { price: formatMoney(base, locale) })}
                </span>
              </div>
              {list.length > 0 ? (
                <div className="flex gap-2 text-xs text-muted-foreground">
                  <span className="w-16 text-right">{t('products.tierPiecesHead')}</span>
                  <span className="w-24 text-right">{t('products.tierPriceHead')}</span>
                </div>
              ) : null}
              {list.map((row, index) => (
                <div key={row.key} className="flex items-center gap-2">
                  <Input
                    inputMode="numeric"
                    value={row.quantity}
                    placeholder="10"
                    onChange={(event) =>
                      update(variant.id, (all) =>
                        all.map((item, at) =>
                          at === index ? { ...item, quantity: event.target.value } : item,
                        ),
                      )
                    }
                    aria-label={t('products.tierQuantityOf', { name: label })}
                    className="w-16 text-right tabular-nums"
                  />
                  <Input
                    inputMode="decimal"
                    value={row.price}
                    placeholder="0"
                    onChange={(event) =>
                      update(variant.id, (all) =>
                        all.map((item, at) =>
                          at === index ? { ...item, price: event.target.value } : item,
                        ),
                      )
                    }
                    aria-label={t('products.tierPriceOf', { name: label })}
                    className="w-24 text-right tabular-nums"
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={t('products.tierRemove')}
                    onClick={() => update(variant.id, (all) => all.filter((_, at) => at !== index))}
                  >
                    <X aria-hidden />
                  </Button>
                </div>
              ))}
              {problem ? <p className="text-xs text-danger">{problem}</p> : null}
              {list.length < MAX_PRICE_TIERS ? (
                <button
                  type="button"
                  onClick={() =>
                    update(variant.id, (all) => [
                      ...all,
                      { key: crypto.randomUUID(), quantity: '', price: '' },
                    ])
                  }
                  className="flex items-center gap-1 rounded-sm text-control font-medium text-link transition-colors duration-150 hover:underline"
                >
                  <Plus className="size-3.5" aria-hidden />
                  {t('products.tierAdd')}
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-muted-foreground">{t('products.minSavedWithPage')}</p>
    </Card>
  );
}
