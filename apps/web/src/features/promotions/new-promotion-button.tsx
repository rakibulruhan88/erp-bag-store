'use client';

import { cleanAmount } from '@bag-erp/shared';
import type { VariantSearchHit } from '@bag-erp/shared';
import { Plus, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { FormError } from '@/components/ui/form-error';
import { Select } from '@/components/ui/select';
import { VariantSearchBox } from '@/features/catalog/variant-search-box';
import { explain } from '@/features/purchasing/explain';
import { browserApi } from '@/lib/browser-api';
import { cn } from '@/lib/cn';

type Target = 'everything' | 'category' | 'product';

interface Choice {
  id: string;
  name: string;
}

/** Starts a promotion: a name, a share off, the days, and what it is on. */
export function NewPromotionButton({
  categories,
  stores,
  today,
}: {
  categories: Array<Choice & { parentName: string | null }>;
  stores: Choice[];
  /** The shop's date today, YYYY-MM-DD. */
  today: string;
}) {
  const t = useTranslations();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [percent, setPercent] = useState('');
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [target, setTarget] = useState<Target>('category');
  const [category, setCategory] = useState(categories[0]?.id ?? '');
  const [product, setProduct] = useState<Choice | null>(null);
  const [store, setStore] = useState('');
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  function reset() {
    setName('');
    setPercent('');
    setFrom(today);
    setTo(today);
    setTarget('category');
    setProduct(null);
    setStore('');
    setFailure(null);
  }

  async function start() {
    // "10%", "১০" and " 10 " all mean ten percent.
    const share = cleanAmount(percent.replace('%', ''));
    const problem =
      name.trim().length < 2
        ? t('promotions.nameMissing')
        : !/^\d{1,2}(\.\d{1,2})?$/.test(share) || Number(share) <= 0
          ? t('promotions.percentBad')
          : target === 'category' && !category
            ? t('promotions.categoryMissing')
            : target === 'product' && !product
              ? t('promotions.productMissing')
              : null;
    if (problem) {
      setFailure(problem);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      const { data, error } = await browserApi.POST('/api/v1/promotions', {
        body: {
          name: name.trim(),
          percent: share,
          startsOn: from,
          endsOn: to,
          categoryId: target === 'category' ? category : null,
          productId: target === 'product' ? (product?.id ?? null) : null,
          locationId: store || null,
        },
      });
      if (data) {
        setOpen(false);
        reset();
        router.refresh();
      } else {
        setFailure(explain(t, error));
      }
    } catch {
      setFailure(t('errors.UNEXPECTED'));
    }
    setPending(false);
  }

  const targets: Array<{ value: Target; label: string }> = [
    { value: 'category', label: t('promotions.aCategory') },
    { value: 'product', label: t('promotions.aProduct') },
    { value: 'everything', label: t('promotions.everything') },
  ];

  return (
    <>
      <Button variant="primary" onClick={() => setOpen(true)}>
        <Plus aria-hidden />
        {t('promotions.new')}
      </Button>
      <Dialog
        open={open}
        onOpenChange={(next) => !pending && setOpen(next)}
        title={t('promotions.new')}
        footer={
          <>
            <Button onClick={() => setOpen(false)} disabled={pending}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="primary"
              className="min-w-24"
              onClick={() => void start()}
              disabled={pending}
            >
              {pending ? t('promotions.starting') : t('promotions.start')}
            </Button>
          </>
        }
      >
        <div className="space-y-4 p-4">
          {failure ? <FormError>{failure}</FormError> : null}
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <Field
                label={t('promotions.name')}
                value={name}
                placeholder={t('promotions.namePlaceholder')}
                maxLength={80}
                onChange={(event) => setName(event.target.value)}
              />
            </div>
            <Field
              label={t('promotions.percent')}
              inputMode="decimal"
              value={percent}
              placeholder="10"
              onChange={(event) => setPercent(event.target.value)}
              className="text-right tabular-nums"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label={t('promotions.from')}
              type="date"
              value={from}
              min={today}
              onChange={(event) => setFrom(event.target.value)}
            />
            <Field
              label={t('promotions.to')}
              type="date"
              value={to}
              min={from}
              onChange={(event) => setTo(event.target.value)}
            />
          </div>
          <fieldset className="space-y-2">
            <legend className="mb-1 text-control">{t('promotions.appliesTo')}</legend>
            <div className="grid grid-cols-3 gap-1 rounded-md bg-surface-muted p-1">
              {targets.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={target === option.value}
                  onClick={() => setTarget(option.value)}
                  className={cn(
                    'h-7 rounded-sm text-control font-medium transition-colors duration-150 ease-standard',
                    target === option.value
                      ? 'bg-surface text-foreground shadow-button'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>
            {target === 'category' ? (
              <Select
                value={category}
                onChange={(event) => setCategory(event.target.value)}
                aria-label={t('promotions.chooseCategory')}
              >
                {categories.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.parentName ? `${entry.parentName} › ${entry.name}` : entry.name}
                  </option>
                ))}
              </Select>
            ) : null}
            {target === 'product' ? (
              product ? (
                <p className="flex items-center justify-between rounded-md border border-border px-3 py-2">
                  <span className="font-medium">{product.name}</span>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={t('common.remove')}
                    onClick={() => setProduct(null)}
                  >
                    <X aria-hidden />
                  </Button>
                </p>
              ) : (
                <VariantSearchBox
                  onPick={(hit: VariantSearchHit) =>
                    setProduct({ id: hit.product.id, name: hit.product.name })
                  }
                  placeholder={t('promotions.chooseProduct')}
                />
              )
            ) : null}
          </fieldset>
          {stores.length > 1 ? (
            <label className="block space-y-1">
              <span className="block text-control">{t('promotions.store')}</span>
              <Select value={store} onChange={(event) => setStore(event.target.value)}>
                <option value="">{t('promotions.allStores')}</option>
                {stores.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.name}
                  </option>
                ))}
              </Select>
            </label>
          ) : null}
        </div>
      </Dialog>
    </>
  );
}
