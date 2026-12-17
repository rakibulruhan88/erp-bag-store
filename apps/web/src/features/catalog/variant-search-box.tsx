'use client';

import { variantLabel, type VariantSearchHit } from '@bag-erp/shared';
import { Search } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/cn';
import { browserApi } from '@/lib/browser-api';

/**
 * Finds a sellable item by scanning its barcode or typing part of its name or
 * SKU. A scanner types the code and presses Enter: a single exact match is
 * picked at once, so scanning item after item needs no clicks. When several
 * match, Enter or the arrow keys mark one and Enter adds the marked one:
 * a scan never adds an item nobody chose.
 */
export function VariantSearchBox({
  onPick,
  placeholder,
  autoFocus = false,
  size = 'md',
  floating = false,
  inputRef,
  priceOf,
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
  /** The price to show beside each match, already formatted. */
  priceOf?: (hit: VariantSearchHit) => string;
}) {
  const t = useTranslations();
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<{ query: string; items: VariantSearchHit[] } | null>(null);
  /** The last scan or Enter that found nothing, shown until the next one. */
  const [missed, setMissed] = useState<string | null>(null);
  /** The match marked with the keyboard; -1 until one is. */
  const [active, setActive] = useState(-1);
  const listId = useId();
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
    setActive(-1);
    return found;
  }

  function pick(hit: VariantSearchHit) {
    onPick(hit);
    setQuery('');
    setHits(null);
    setActive(-1);
    box.current?.focus();
  }

  const shown = hits?.query === query.trim() ? hits.items : null;

  async function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (shown && shown.length > 0) {
        event.preventDefault();
        const step = event.key === 'ArrowDown' ? 1 : -1;
        setActive((index) => Math.min(Math.max(index + step, 0), shown.length - 1));
      }
      return;
    }
    // Ctrl+Enter belongs to the page (it completes a sale at the counter).
    if (event.key !== 'Enter' || event.ctrlKey || event.metaKey) {
      return;
    }
    event.preventDefault();
    const text = query.trim();
    if (!text) {
      return;
    }
    clearTimeout(timer.current);
    const marked = shown?.[active];
    if (marked) {
      setMissed(null);
      pick(marked);
      return;
    }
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
      return;
    }
    setActive(0);
  }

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
            setActive(-1);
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
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={Boolean(shown && shown.length > 0)}
          aria-controls={listId}
          aria-activedescendant={shown?.[active] ? `${listId}-${active}` : undefined}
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
            <ul id={listId} role="listbox" aria-label={placeholder}>
              {shown.map((hit, index) => (
                <li
                  key={hit.id}
                  id={`${listId}-${index}`}
                  role="option"
                  aria-selected={index === active}
                  className="border-b border-border last:border-b-0"
                >
                  <button
                    type="button"
                    onClick={() => pick(hit)}
                    className={cn(
                      'flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors duration-150 hover:bg-surface-muted',
                      index === active && 'bg-info-subtle hover:bg-info-subtle',
                    )}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block md:truncate">{hit.product.name}</span>
                      <span className="block text-xs text-muted-foreground">
                        {variantLabel(hit) || t('labels.single')}
                        <span lang="en" className="ml-2 whitespace-nowrap tabular-nums md:hidden">
                          {hit.sku}
                        </span>
                      </span>
                    </span>
                    <span
                      lang="en"
                      className="text-xs whitespace-nowrap text-muted-foreground tabular-nums max-md:hidden"
                    >
                      {hit.sku}
                    </span>
                    {priceOf ? (
                      <span className="min-w-20 text-right font-medium whitespace-nowrap tabular-nums">
                        {priceOf(hit)}
                      </span>
                    ) : null}
                    <span className="text-xs font-medium text-link max-md:hidden">
                      {t('labels.add')}
                    </span>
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
