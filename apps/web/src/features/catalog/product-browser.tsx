'use client';

import type { ProductListItem } from '@bag-erp/shared';
import { Search } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { FormError } from '@/components/ui/form-error';
import { Input } from '@/components/ui/input';
import { errorKeyOf, type ErrorKey } from '@/lib/api-error';
import { browserApi } from '@/lib/browser-api';
import { formatNumber } from '@/lib/format';
import { ListThumb } from './product-thumb';

/**
 * Finds products and puts the ticked ones in a category. Each row says where
 * the product is now, because adding it here takes it out of there.
 */
export function ProductBrowser({
  categoryId,
  onClose,
  onMoved,
}: {
  categoryId: string;
  onClose: () => void;
  onMoved: () => void;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const [searchText, setSearchText] = useState('');
  const [search, setSearch] = useState('');
  const [found, setFound] = useState<{ search: string; items: ProductListItem[] } | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [failure, setFailure] = useState<ErrorKey | null>(null);
  const [pending, setPending] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    let stale = false;
    browserApi
      .GET('/api/v1/catalog/products', {
        params: { query: { page: 1, pageSize: 50, status: 'all', search: search || undefined } },
      })
      .then(({ data, error }) => {
        if (stale) {
          return;
        }
        if (data) {
          setFound({ search, items: data.items });
        } else {
          setFailure(errorKeyOf(error));
        }
      })
      .catch(() => {
        if (!stale) {
          setFailure('UNEXPECTED');
        }
      });
    return () => {
      stale = true;
    };
  }, [search]);

  useEffect(() => () => clearTimeout(timer.current), []);

  async function move() {
    setPending(true);
    setFailure(null);
    try {
      const { data, error } = await browserApi.PUT('/api/v1/catalog/categories/{id}/products', {
        params: { path: { id: categoryId } },
        body: { productIds: [...chosen] },
      });
      if (data) {
        onMoved();
        return;
      }
      setFailure(errorKeyOf(error));
    } catch {
      setFailure('UNEXPECTED');
    }
    setPending(false);
  }

  const items = found?.search === search ? found.items : null;

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
      title={t('categories.browseTitle')}
      className="h-[40rem] max-w-2xl"
      footer={
        <>
          <span className="mr-auto text-muted-foreground" role="status">
            {t('categories.selectedCount', { count: formatNumber(chosen.size, locale) })}
          </span>
          <Button onClick={onClose} disabled={pending}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" onClick={move} disabled={pending || chosen.size === 0}>
            {pending ? t('common.working') : t('categories.addSelected')}
          </Button>
        </>
      }
    >
      <div className="space-y-2 border-b border-border p-3">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            value={searchText}
            onChange={(event) => {
              const value = event.target.value;
              setSearchText(value);
              clearTimeout(timer.current);
              timer.current = setTimeout(() => setSearch(value.trim()), 300);
            }}
            placeholder={t('categories.browseSearch')}
            aria-label={t('categories.browseSearch')}
            className="pl-8"
            autoFocus
          />
        </div>
        {failure ? <FormError>{t(`errors.${failure}`)}</FormError> : null}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {items === null ? (
          <p className="p-4 text-muted-foreground">{t('common.working')}</p>
        ) : items.length === 0 ? (
          <p className="p-4 text-muted-foreground">{t('categories.noResults')}</p>
        ) : (
          <ul>
            {items.map((product) => {
              const here = product.category.id === categoryId;
              return (
                <li key={product.id} className="border-b border-border last:border-b-0">
                  <label className="flex cursor-pointer items-center gap-3 px-4 py-2 transition-colors duration-150 hover:bg-surface-muted has-disabled:cursor-default has-disabled:hover:bg-transparent">
                    <input
                      type="checkbox"
                      className="size-4 shrink-0 accent-(--accent) disabled:opacity-60"
                      checked={here || chosen.has(product.id)}
                      disabled={here}
                      onChange={(event) =>
                        setChosen((current) => {
                          const next = new Set(current);
                          if (event.target.checked) {
                            next.add(product.id);
                          } else {
                            next.delete(product.id);
                          }
                          return next;
                        })
                      }
                    />
                    <ListThumb media={product.cover} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{product.name}</span>
                      <span className="block text-xs text-muted-foreground">
                        {here
                          ? t('categories.alreadyHere')
                          : t('categories.currentlyIn', { name: product.category.name })}
                      </span>
                    </span>
                    <span lang="en" className="tabular-nums text-xs text-muted-foreground">
                      {product.code}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Dialog>
  );
}
