'use client';

import type { Category, MediaFile, ProductListItem } from '@bag-erp/shared';
import { ArrowLeft, ImagePlus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { ButtonLink } from '@/components/ui/button-link';
import { Card } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { FormError } from '@/components/ui/form-error';
import { Select } from '@/components/ui/select';
import { StatusBadge } from '@/components/ui/status-badge';
import { Textarea } from '@/components/ui/textarea';
import { MediaPicker } from '@/features/media/media-picker';
import { MediaThumb } from '@/features/media/media-thumb';
import { errorKeyOf, type ErrorKey } from '@/lib/api-error';
import { browserApi } from '@/lib/browser-api';
import { formatNumber } from '@/lib/format';
import { useLeaveGuard } from '@/lib/use-leave-guard';
import { SaveBar } from './editor/save-bar';
import { ProductBrowser } from './product-browser';
import { ListThumb } from './product-thumb';

interface Draft {
  name: string;
  description: string;
  parentId: string;
  isActive: boolean;
  image: MediaFile | null;
}

const draftOf = (category: Category | null): Draft => ({
  name: category?.name ?? '',
  description: category?.description ?? '',
  parentId: category?.parentId ?? '',
  isActive: category?.isActive ?? true,
  image: category?.image ?? null,
});

const snapshot = (draft: Draft) =>
  JSON.stringify([
    draft.name.trim(),
    draft.description.trim(),
    draft.parentId,
    draft.isActive,
    draft.image?.id ?? null,
  ]);

/**
 * The page a category is created and edited on: its name, description and
 * picture, where it sits, and the products in it. The details are one working
 * copy saved from the bar at the top; products are moved in at once.
 */
export function CategoryEditor({
  category,
  categories,
  products,
  editable,
}: {
  /** `null` for a category that does not exist yet. */
  category: Category | null;
  /** Every category, to choose a parent from. */
  categories: Category[];
  /** The first products in it, sub-categories included. */
  products: ProductListItem[];
  editable: boolean;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const [current, setCurrent] = useState(category);
  const [baseline, setBaseline] = useState(() => draftOf(category));
  const [draft, setDraft] = useState(baseline);
  const [failure, setFailure] = useState<ErrorKey | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [pickingImage, setPickingImage] = useState(false);
  const [browsing, setBrowsing] = useState(false);
  const failureRef = useRef<HTMLDivElement>(null);

  const dirty = snapshot(draft) !== snapshot(baseline);
  const hasChildren = current ? categories.some((item) => item.parentId === current.id) : false;
  const parents = categories.filter(
    (item) =>
      !item.parentId && item.id !== current?.id && (item.isActive || item.id === draft.parentId),
  );
  const total = category?.productCount ?? 0;

  const leaveGuard = useLeaveGuard(dirty);

  useEffect(() => {
    if (failure) {
      failureRef.current?.scrollIntoView({ block: 'center' });
    }
  }, [failure]);

  const set = (fields: Partial<Draft>) => {
    setDraft((value) => ({ ...value, ...fields }));
    setSaved(false);
  };

  async function save() {
    if (!draft.name.trim()) {
      setFailure('CATEGORY_NAME_REQUIRED');
      return;
    }
    setSaving(true);
    setFailure(null);
    const body = {
      name: draft.name.trim(),
      description: draft.description.trim() || null,
      parentId: draft.parentId || null,
      isActive: draft.isActive,
      imageId: draft.image?.id ?? null,
    };
    try {
      if (!current) {
        const { data, error } = await browserApi.POST('/api/v1/catalog/categories', { body });
        if (data) {
          router.push(`/categories/${data.id}`);
          router.refresh();
          return;
        }
        setFailure(errorKeyOf(error));
      } else {
        const { data, error } = await browserApi.PUT('/api/v1/catalog/categories/{id}', {
          params: { path: { id: current.id } },
          body,
        });
        if (data) {
          const fresh = draftOf(data);
          setCurrent(data);
          setBaseline(fresh);
          setDraft(fresh);
          setSaved(true);
          router.refresh();
        } else {
          setFailure(errorKeyOf(error));
        }
      }
    } catch {
      setFailure('UNEXPECTED');
    }
    setSaving(false);
  }

  function discard() {
    if (current) {
      setDraft(baseline);
      setFailure(null);
    } else {
      router.push('/categories');
    }
  }

  return (
    <>
      {leaveGuard}
      {editable && (dirty || !current) ? (
        <SaveBar
          message={current ? t('products.unsaved') : t('categories.unsavedNew')}
          saving={saving}
          onDiscard={discard}
          onSave={save}
        />
      ) : null}

      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1">
        <ButtonLink
          href="/categories"
          variant="ghost"
          size="icon"
          className="-ml-1.5"
          aria-label={t('categories.backToList')}
        >
          <ArrowLeft aria-hidden />
        </ButtonLink>
        <h1 className="min-w-0 truncate text-xl font-semibold tracking-tight">
          {current?.name ?? t('categories.newTitle')}
        </h1>
        {current ? (
          <StatusBadge tone={current.isActive ? 'success' : 'neutral'}>
            {current.isActive ? t('common.active') : t('common.inactive')}
          </StatusBadge>
        ) : null}
        {saved && !dirty ? (
          <span role="status" className="animate-fade-in text-success">
            {t('common.saved')}
          </span>
        ) : null}
      </div>

      <div ref={failureRef} className={failure ? 'mb-4' : undefined}>
        {failure ? <FormError>{t(`errors.${failure}`)}</FormError> : null}
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-main-aside">
        <div className="min-w-0 space-y-4">
          <Card className="space-y-3.5 p-4">
            <Field
              label={t('categories.titleLabel')}
              value={draft.name}
              onChange={(event) => set({ name: event.target.value })}
              placeholder={t('categories.titlePlaceholder')}
              maxLength={100}
              autoComplete="off"
              disabled={!editable}
            />
            <label className="block space-y-1">
              <span className="block">{t('categories.description')}</span>
              <Textarea
                value={draft.description}
                onChange={(event) => set({ description: event.target.value })}
                maxLength={2000}
                rows={5}
                disabled={!editable}
              />
            </label>
          </Card>

          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 p-4 pb-3">
              <h2 className="text-sm font-semibold">{t('categories.productsTitle')}</h2>
              {editable && current ? (
                <Button onClick={() => setBrowsing(true)} disabled={!current.isActive}>
                  {t('categories.browse')}
                </Button>
              ) : null}
              {editable && current && !current.isActive ? (
                <p className="basis-full text-xs text-muted-foreground">
                  {t('categories.offNoAdd')}
                </p>
              ) : null}
            </div>

            {!current ? (
              <p className="px-4 pb-4 text-muted-foreground">{t('categories.saveFirst')}</p>
            ) : products.length === 0 ? (
              <p className="px-4 pb-4 text-muted-foreground">{t('categories.noProducts')}</p>
            ) : (
              <>
                <ol className="border-t border-border">
                  {products.map((product, index) => (
                    <li
                      key={product.id}
                      className="flex items-center gap-3 border-b border-border px-4 py-2 last:border-b-0"
                    >
                      <span className="w-6 shrink-0 text-right text-muted-foreground tabular-nums">
                        {formatNumber(index + 1, locale)}.
                      </span>
                      <ListThumb media={product.cover} />
                      <span className="min-w-0 flex-1">
                        <Link
                          href={`/products/${product.id}`}
                          className="font-medium hover:underline"
                        >
                          {product.name}
                        </Link>
                        {product.category.id !== current.id ? (
                          <span className="block text-xs text-muted-foreground">
                            {product.category.name}
                          </span>
                        ) : null}
                      </span>
                      <StatusBadge tone={product.isActive ? 'success' : 'neutral'}>
                        {product.isActive ? t('common.active') : t('common.inactive')}
                      </StatusBadge>
                    </li>
                  ))}
                </ol>
                <div className="space-y-1 border-t border-border bg-surface-muted px-4 py-2.5 text-xs text-muted-foreground">
                  {total > products.length ? (
                    <Link
                      href={`/products?categoryId=${current.id}&status=all`}
                      className="text-link hover:underline"
                    >
                      {t('categories.seeAll', { count: formatNumber(total, locale) })}
                    </Link>
                  ) : null}
                  {editable ? <p>{t('categories.moveHint')}</p> : null}
                </div>
              </>
            )}
          </Card>
        </div>

        <div className="min-w-0 space-y-4">
          <Card className="space-y-2 p-4">
            <h2 className="text-sm font-semibold">{t('products.statusTitle')}</h2>
            <Select
              value={draft.isActive ? 'active' : 'inactive'}
              onChange={(event) => set({ isActive: event.target.value === 'active' })}
              aria-label={t('products.statusTitle')}
              disabled={!editable}
            >
              <option value="active">{t('products.statusActive')}</option>
              <option value="inactive">{t('products.statusInactive')}</option>
            </Select>
          </Card>

          <Card className="space-y-2.5 p-4">
            <h2 className="text-sm font-semibold">{t('categories.imageTitle')}</h2>
            {draft.image ? (
              <>
                <div className="aspect-square overflow-hidden rounded-lg border border-border bg-surface-muted">
                  <MediaThumb media={draft.image} />
                </div>
                {editable ? (
                  <div className="flex gap-2">
                    <Button size="sm" onClick={() => setPickingImage(true)}>
                      {t('categories.changeImage')}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => set({ image: null })}>
                      {t('categories.removeImage')}
                    </Button>
                  </div>
                ) : null}
              </>
            ) : (
              <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border-strong bg-surface-muted px-4 py-8">
                <ImagePlus className="size-5 text-muted-foreground" aria-hidden />
                {editable ? (
                  <Button onClick={() => setPickingImage(true)}>{t('categories.addImage')}</Button>
                ) : null}
              </div>
            )}
          </Card>

          <Card className="space-y-2 p-4">
            <h2 className="text-sm font-semibold">{t('categories.parentTitle')}</h2>
            <Select
              value={draft.parentId}
              onChange={(event) => set({ parentId: event.target.value })}
              aria-label={t('categories.parentTitle')}
              disabled={!editable || hasChildren}
            >
              <option value="">{t('categories.topLevel')}</option>
              {parents.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </Select>
            {editable && hasChildren ? (
              <p className="text-xs text-muted-foreground">{t('categories.hasChildrenNote')}</p>
            ) : null}
            {hasChildren ? (
              <p className="text-xs text-muted-foreground">{t('categories.parentLocked')}</p>
            ) : null}
          </Card>
        </div>
      </div>

      {pickingImage ? (
        <MediaPicker
          open
          onOpenChange={setPickingImage}
          initial={draft.image ? [draft.image] : []}
          max={1}
          only="IMAGE"
          onDone={(chosen) => set({ image: chosen[0] ?? null })}
        />
      ) : null}

      {browsing && current ? (
        <ProductBrowser
          categoryId={current.id}
          onClose={() => setBrowsing(false)}
          onMoved={() => {
            setBrowsing(false);
            router.refresh();
          }}
        />
      ) : null}
    </>
  );
}
