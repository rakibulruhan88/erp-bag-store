'use client';

import type { AttributeValue, Product, ProductStock } from '@bag-erp/shared';
import { ArrowLeft, Barcode, History } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { ButtonLink } from '@/components/ui/button-link';
import { Card } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { FormError } from '@/components/ui/form-error';
import { Select } from '@/components/ui/select';
import { StatusBadge } from '@/components/ui/status-badge';
import { Textarea } from '@/components/ui/textarea';
import { ProductStockCard } from '@/features/inventory/product-stock-card';
import { MinPriceCard, type MinPriceControls } from './min-price-card';
import { QuantityPricesCard, type QuantityPriceControls } from './quantity-prices-card';
import { useLeaveGuard } from '@/lib/use-leave-guard';
import { MediaGallery } from '@/features/media/media-gallery';
import { errorKeyOf, type ErrorKey } from '@/lib/api-error';
import { browserApi } from '@/lib/browser-api';
import { CategoryOptions, NamedOptions, type CatalogOptions } from '../options';
import {
  createBodyOf,
  draftOf,
  emptyDraft,
  linesOf,
  pageSnapshot,
  priceChangesOf,
  lineProblemOf,
  problemOf,
  saveBodyOf,
  withRow,
  type Draft,
} from './draft';
import { PriceHistoryDialog } from './price-history-dialog';
import { SaveBar } from './save-bar';
import { VariantsCard } from './variants-card';

type PriceChanges = ReturnType<typeof priceChangesOf>;

/**
 * The page a product is created and edited on. Everything on it is one
 * working copy: nothing is saved until Save, which the bar at the top offers
 * as soon as something has changed, next to Discard.
 */
export function ProductEditor({
  product,
  options,
  canManage,
  canPrice,
  stock = null,
}: {
  /** `null` for a product that does not exist yet. */
  product: Product | null;
  options: CatalogOptions;
  canManage: boolean;
  canPrice: boolean;
  /** Where the product's stock is; `null` for those who may not see stock. */
  stock?: ProductStock | null;
}) {
  const t = useTranslations();
  const router = useRouter();
  const [current, setCurrent] = useState(product);
  const [baseline, setBaseline] = useState<Draft>(() =>
    product ? draftOf(product) : emptyDraft(),
  );
  const [draft, setDraft] = useState(baseline);
  const [attributes, setAttributes] = useState<AttributeValue[]>(options.attributes);
  const [failure, setFailure] = useState<ErrorKey | null>(null);
  /** Which colour or size the problem is on, when it is on one. */
  const [failureLine, setFailureLine] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [reason, setReason] = useState('');
  const [history, setHistory] = useState(false);
  const failureRef = useRef<HTMLDivElement>(null);

  // The stock answer carries `avgCost` only for those who may see costs.
  const costs = stock?.variants.some((variant) => variant.avgCost !== undefined)
    ? Object.fromEntries(
        stock.variants.flatMap((variant) =>
          variant.avgCost ? [[variant.variantId, variant.avgCost] as const] : [],
        ),
      )
    : undefined;

  const priceChanges = current ? priceChangesOf(draft, baseline) : [];
  const pageDirty = pageSnapshot(draft) !== pageSnapshot(baseline);
  const [minDirty, setMinDirty] = useState(false);
  const minControls = useRef<MinPriceControls | null>(null);
  const [tiersDirty, setTiersDirty] = useState(false);
  const tierControls = useRef<QuantityPriceControls | null>(null);
  const dirty = pageDirty || priceChanges.length > 0 || minDirty || tiersDirty;
  const leaveGuard = useLeaveGuard(dirty);

  const single = draft.options.every((option) => option.valueIds.length === 0);
  const plain = single ? linesOf(draft)[0] : undefined;
  const priceLocked = !canManage || (plain?.row.id != null && !canPrice);

  useEffect(() => {
    if (failure) {
      failureRef.current?.scrollIntoView({ block: 'center' });
    }
  }, [failure]);

  const change = (update: (draft: Draft) => Draft) => {
    setDraft(update);
    setSaved(false);
  };
  const set = (fields: Partial<Draft>) => change((d) => ({ ...d, ...fields }));

  /** Starts again from what the server now has, keeping prices it refused. */
  function adopt(latest: Product, pending: PriceChanges) {
    const fresh = draftOf(latest);
    setCurrent(latest);
    setBaseline(fresh);
    const rows = { ...fresh.rows };
    for (const [key, row] of Object.entries(rows)) {
      const typed = pending.find((item) => item.variantId === row.id);
      if (typed) {
        rows[key] = {
          ...row,
          retailPrice: typed.retailPrice,
          wholesalePrice: typed.wholesalePrice ?? '',
        };
      }
    }
    setDraft({ ...fresh, rows });
  }

  async function save() {
    const problem = problemOf(draft, current ? baseline : null);
    if (problem) {
      const onLine = lineProblemOf(draft, current ? baseline : null);
      setFailure(problem);
      setFailureLine(
        onLine
          ? Object.values(onLine.line.combo)
              .filter((valueId): valueId is string => Boolean(valueId))
              .map((valueId) => attributes.find((item) => item.id === valueId)?.name ?? '')
              .filter(Boolean)
              .join(' / ') || t('products.single')
          : null,
      );
      return;
    }
    setFailureLine(null);
    setSaving(true);
    setFailure(null);
    try {
      if (!current) {
        const { data, error } = await browserApi.POST('/api/v1/catalog/products', {
          body: createBodyOf(draft),
        });
        if (data) {
          router.push(`/products/${data.id}`);
          router.refresh();
          return;
        }
        setFailure(errorKeyOf(error));
      } else {
        const params = { path: { id: current.id } };
        let latest = current;
        let refused: unknown = null;

        if (pageDirty) {
          const { data, error } = await browserApi.PUT('/api/v1/catalog/products/{id}/page', {
            params,
            body: saveBodyOf(draft),
          });
          if (data) {
            latest = data;
          } else {
            refused = error ?? {};
          }
        }
        // Prices are their own step: they need their own permission, and each
        // change is written to the price history.
        let pending: PriceChanges = [];
        if (!refused && priceChanges.length > 0) {
          const { data, error } = await browserApi.PUT('/api/v1/catalog/products/{id}/prices', {
            params,
            body: { reason: reason.trim() || null, prices: priceChanges },
          });
          if (data) {
            latest = data;
          } else {
            refused = error ?? {};
            pending = priceChanges;
          }
        }

        // The lowest prices, saved by their card; it shows what it could not save.
        if (!refused && minDirty && !(await minControls.current?.save())) {
          refused = 'min-price';
        }
        // The quantity steps last: they are checked against the prices just saved.
        if (!refused && tiersDirty) {
          const withTiers = await tierControls.current?.save();
          if (withTiers) {
            latest = withTiers;
          } else {
            refused = 'min-price';
          }
        }

        if (refused === 'min-price') {
          // Nothing more to say here: the card names the item that failed.
        } else if (refused && latest === current) {
          setFailure(errorKeyOf(refused));
        } else {
          adopt(latest, pending);
          router.refresh();
          if (refused) {
            setFailure(errorKeyOf(refused));
          } else {
            setReason('');
            setSaved(true);
          }
        }
      }
    } catch {
      setFailure('UNEXPECTED');
    }
    setSaving(false);
  }

  function discard() {
    minControls.current?.reset();
    tierControls.current?.reset();
    if (current) {
      setDraft(baseline);
      setReason('');
      setFailure(null);
    } else {
      router.push('/products');
    }
  }

  return (
    <>
      {leaveGuard}
      {(canManage || minDirty || tiersDirty) && (dirty || !current) ? (
        <SaveBar
          message={current ? t('products.unsaved') : t('products.unsavedNew')}
          saving={saving}
          onDiscard={discard}
          onSave={save}
        />
      ) : null}

      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1">
        <ButtonLink
          href="/products"
          variant="ghost"
          size="icon"
          className="-ml-1.5"
          aria-label={t('products.backToList')}
        >
          <ArrowLeft aria-hidden />
        </ButtonLink>
        <h1 className="min-w-0 truncate text-xl font-semibold tracking-tight">
          {current?.name ?? t('products.newTitle')}
        </h1>
        {current ? (
          <>
            <StatusBadge tone={current.isActive ? 'success' : 'neutral'}>
              {current.isActive ? t('common.active') : t('common.inactive')}
            </StatusBadge>
            <span lang="en" className="tabular-nums text-xs text-muted-foreground">
              {current.code}
            </span>
          </>
        ) : null}
        {saved && !dirty ? (
          <span role="status" className="animate-fade-in text-success">
            {t('common.saved')}
          </span>
        ) : null}
        {current ? (
          <ButtonLink href={`/labels?product=${current.id}`} className="ml-auto">
            <Barcode aria-hidden />
            {t('labels.print')}
          </ButtonLink>
        ) : null}
      </div>

      <div ref={failureRef} className={failure ? 'mb-4' : undefined}>
        {failure ? (
          <FormError>
            {failureLine ? `${failureLine}: ` : ''}
            {t(`errors.${failure}`)}
          </FormError>
        ) : null}
      </div>
      {canManage ? null : <p className="mb-4 text-muted-foreground">{t('products.readOnly')}</p>}

      <div className="grid items-start gap-4 lg:grid-cols-main-aside">
        <div className="min-w-0 space-y-4">
          <Card className="space-y-3.5 p-4">
            <Field
              label={t('products.productName')}
              value={draft.name}
              onChange={(event) => set({ name: event.target.value })}
              maxLength={150}
              autoComplete="off"
              disabled={!canManage}
            />
            <label className="block space-y-1">
              <span className="block">{t('products.description')}</span>
              <Textarea
                value={draft.description}
                onChange={(event) => set({ description: event.target.value })}
                maxLength={2000}
                rows={5}
                disabled={!canManage}
              />
            </label>
            <div className="space-y-1.5">
              <span className="block">{t('media.title')}</span>
              <MediaGallery
                items={draft.media}
                onChange={(media) => set({ media })}
                editable={canManage}
                disabled={saving}
              />
              {canManage && draft.media.length > 0 ? (
                <p className="text-xs text-muted-foreground">{t('media.help')}</p>
              ) : null}
            </div>
          </Card>

          {plain ? (
            <>
              <Card className="space-y-3.5 p-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold">{t('products.pricingTitle')}</h2>
                  {plain.row.id ? (
                    <Button variant="ghost" size="sm" onClick={() => setHistory(true)}>
                      <History aria-hidden />
                      {t('products.history')}
                    </Button>
                  ) : null}
                </div>
                <div className="grid gap-3.5 sm:grid-cols-2">
                  <Field
                    label={t('products.retailPrice')}
                    inputMode="decimal"
                    value={plain.row.retailPrice}
                    onChange={(event) =>
                      change((d) => withRow(d, plain.key, { retailPrice: event.target.value }))
                    }
                    disabled={priceLocked}
                    className="tabular-nums"
                  />
                  <Field
                    label={t('products.wholesalePrice')}
                    inputMode="decimal"
                    value={plain.row.wholesalePrice}
                    onChange={(event) =>
                      change((d) => withRow(d, plain.key, { wholesalePrice: event.target.value }))
                    }
                    disabled={priceLocked}
                    className="tabular-nums"
                  />
                </div>
                {canManage && !canPrice && current ? (
                  <p className="text-xs text-muted-foreground">{t('products.priceLockedNote')}</p>
                ) : null}
                {priceChanges.length > 0 ? (
                  <div className="animate-fade-in">
                    <Field
                      label={t('products.priceReason')}
                      value={reason}
                      onChange={(event) => setReason(event.target.value)}
                      maxLength={200}
                    />
                  </div>
                ) : null}
              </Card>

              <Card className="space-y-3.5 p-4">
                <h2 className="text-sm font-semibold">{t('products.inventoryTitle')}</h2>
                <div className="grid gap-3.5 sm:grid-cols-2">
                  <Field
                    label={t('products.sku')}
                    value={plain.row.sku ?? ''}
                    placeholder={t('products.skuAuto')}
                    className="tabular-nums"
                    readOnly
                    disabled
                  />
                  <Field
                    label={t('products.barcode')}
                    hint={t('products.barcodeHint')}
                    value={plain.row.barcode}
                    onChange={(event) =>
                      change((d) => withRow(d, plain.key, { barcode: event.target.value }))
                    }
                    maxLength={32}
                    autoComplete="off"
                    disabled={!canManage}
                    className="tabular-nums"
                  />
                </div>
              </Card>
            </>
          ) : null}

          <VariantsCard
            draft={draft}
            update={change}
            attributes={attributes}
            onAttributeCreated={(attribute) => setAttributes((list) => [...list, attribute])}
            editable={canManage}
            canPrice={canPrice}
            priceDirty={priceChanges.length > 0}
            reason={reason}
            onReasonChange={setReason}
            onFailure={setFailure}
            costs={costs}
          />
        </div>

        <div className="min-w-0 space-y-4">
          {current ? (
            <Card className="space-y-2 p-4">
              <h2 className="text-sm font-semibold">{t('products.statusTitle')}</h2>
              <Select
                value={draft.isActive ? 'active' : 'inactive'}
                onChange={(event) => set({ isActive: event.target.value === 'active' })}
                aria-label={t('products.statusTitle')}
                disabled={!canManage}
              >
                <option value="active">{t('products.statusActive')}</option>
                <option value="inactive">{t('products.statusInactive')}</option>
              </Select>
            </Card>
          ) : null}

          {current && stock ? <ProductStockCard stock={stock} productCode={current.code} /> : null}

          {current && canPrice ? (
            <MinPriceCard
              key={current.id}
              product={current}
              ref={minControls}
              onDirtyChange={setMinDirty}
            />
          ) : null}

          {current && canPrice ? (
            <QuantityPricesCard
              key={`${current.id}-tiers`}
              product={current}
              pendingPrices={priceChanges}
              ref={tierControls}
              onDirtyChange={setTiersDirty}
            />
          ) : null}

          <Card className="space-y-3.5 p-4">
            <h2 className="text-sm font-semibold">{t('products.organizationTitle')}</h2>
            <label className="block space-y-1">
              <span className="block">{t('products.category')}</span>
              <Select
                value={draft.categoryId}
                onChange={(event) => set({ categoryId: event.target.value })}
                disabled={!canManage}
              >
                <option value="" disabled>
                  {t('products.chooseCategory')}
                </option>
                <CategoryOptions categories={options.categories} keep={baseline.categoryId} />
              </Select>
            </label>
            {options.categories.length === 0 ? (
              <p className="text-xs text-warning">
                {t('products.noCategoriesYet')}{' '}
                <Link href="/categories/new" className="font-medium underline">
                  {t('products.createCategory')}
                </Link>
              </p>
            ) : null}
            <label className="block space-y-1">
              <span className="block">{t('products.brand')}</span>
              <Select
                value={draft.brandId}
                onChange={(event) => set({ brandId: event.target.value })}
                disabled={!canManage}
              >
                <option value="">{t('products.noBrand')}</option>
                <NamedOptions items={options.brands} keep={baseline.brandId} />
              </Select>
            </label>
          </Card>
        </div>
      </div>

      {history && plain?.row.id ? (
        <PriceHistoryDialog
          variantId={plain.row.id}
          title={current?.name ?? ''}
          onClose={() => setHistory(false)}
        />
      ) : null}
    </>
  );
}
