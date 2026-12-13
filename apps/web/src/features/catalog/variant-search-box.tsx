'use client';

import { variantLabel, type VariantSearchHit } from '@bag-erp/shared';
import { Search } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/cn';
import { browserApi } from '@/lib/browser-api';

/**
 * Finds a sellable item by scanning its barcode or typing part of its name or
 * SKU. A scanner types the code and presses Enter: a single exact match is
 * picked at once, so scanning item after item needs no clicks.
 */
export function VariantSearchBox({
  onPick,
  placeholder,
  autoFocus = false,
  size = 'md',
  floating = false,
  inputRef,
}: {
  onPick: (hit: VariantSearchHit) => void;
  placeholder: string;
  autoFocus?: boolean;
  /** `lg` for the counter, where it is the main thing on the screen. */
  size?: 'md' | 'lg';
  /** The matches float over what is below instead of pushing it down. */
  floating?: boolean;
  /** For a shortcut key that jumps to the box. */
  inputRef?: RefObject<HTMLInputElement | null>;
}) {
  const t = useTranslations();
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<{ query: string; items: VariantSearchHit[] } | null>(null);
  /** The last scan or Enter that found nothing, shown until the next one. */
  const [missed, setMissed] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const ownBox = useRef<HTMLInputElement>(null);
  const box = inputRef ?? ownBox;

  useEffect(() => () => clearTimeout(timer.current), []);

  async function search(text: string): Promise<VariantSearchHit[]> {
    const { data } = await browserApi.GET('/api/v1/catalog/variants/search', {
      params: { query: { q: text, limit: 10 } },
    });
    const found = data?.variants ?? [];
    setHits({ query: text, items: found });
    return found;
  }

  function pick(hit: VariantSearchHit) {
    onPick(hit);
    setQuery('');
    setHits(null);
    box.current?.focus();
  }

  async function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'Enter') {
      return;
    }
    event.preventDefault();
    const text = query.trim();
    if (!text) {
      return;
    }
    clearTimeout(timer.current);
    const found = hits?.query === text ? hits.items : await search(text);
    // A scanned code that is exactly one item's barcode or SKU is that item,
    // even when the same text also appears in other names.
    const exact = found.filter(
      (hit) => hit.sku.toUpperCase() === text.toUpperCase() || hit.barcode === text,
    );
    const [only] = exact.length === 1 ? exact : found;
    if (only && (exact.length === 1 || found.length === 1)) {
      setMissed(null);
      pick(only);
      return;
    }
    if (found.length === 0) {
      // Cleared at once, so the next scan is not added onto this one.
      setMissed(text);
      setQuery('');
      setHits(null);
    }
  }

  const shown = hits?.query === query.trim() ? hits.items : null;

  return (
    <div className={cn(floating ? 'relative' : 'space-y-2')}>
      <div className="relative">
        <Search
          className={cn(
            'pointer-events-none absolute top-1/2 -translate-y-1/2 text-muted-foreground',
            size === 'lg' ? 'left-3.5 size-5' : 'left-2.5 size-4',
          )}
          aria-hidden
        />
        <Input
          ref={box}
          type="search"
          value={query}
          onChange={(event) => {
            const value = event.target.value;
            setQuery(value);
            setMissed(null);
            clearTimeout(timer.current);
            if (value.trim()) {
              timer.current = setTimeout(() => void search(value.trim()), 250);
            } else {
              setHits(null);
            }
          }}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          aria-label={placeholder}
          autoComplete="off"
          className={size === 'lg' ? 'h-12 pl-11 text-base' : 'pl-8'}
          autoFocus={autoFocus}
        />
      </div>
      {missed && !query.trim() ? (
        <p
          role="alert"
          className={cn(
            'rounded-md bg-danger-subtle px-3 py-2 text-danger',
            floating && 'absolute inset-x-0 top-full z-30 mt-1',
          )}
        >
          {t('labels.scanNotFound', { code: missed })}
        </p>
      ) : null}
      {query.trim() ? (
        <div
          className={cn(
            'animate-fade-in overflow-hidden rounded-md border border-border',
            floating && 'absolute inset-x-0 top-full z-30 mt-1 border-0 bg-surface shadow-overlay',
          )}
        >
          {shown === null ? (
            <p className="px-3 py-2 text-muted-foreground">{t('labels.searching')}</p>
          ) : shown.length === 0 ? (
            <p className="px-3 py-2 text-muted-foreground">{t('labels.noMatch')}</p>
          ) : (
            <ul>
              {shown.map((hit) => (
                <li key={hit.id} className="border-b border-border last:border-b-0">
                  <button
                    type="button"
                    onClick={() => pick(hit)}
                    className="flex w-full items-center gap-3 px-3 py-2 text-left transition-colors duration-150 hover:bg-surface-muted"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{hit.product.name}</span>
                      <span className="block text-xs text-muted-foreground">
                        {variantLabel(hit) || t('labels.single')}
                      </span>
                    </span>
                    <span lang="en" className="tabular-nums text-xs text-muted-foreground">
                      {hit.sku}
                    </span>
                    <span className="text-xs font-medium text-link">{t('labels.add')}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
