'use client';

import { hasPermission, PERMISSIONS, type AuthUser } from '@bag-erp/shared';
import {
  ArrowLeftRight,
  Contact,
  CornerDownLeft,
  Package,
  PackagePlus,
  ReceiptText,
  Search,
  ShoppingBag,
  ShoppingCart,
  type LucideIcon,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Dialog as RadixDialog } from 'radix-ui';
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { browserApi } from '@/lib/browser-api';
import { cn } from '@/lib/cn';
import { navGroupsFor } from './navigation';

interface Entry {
  key: string;
  group: 'actions' | 'pages' | 'products' | 'customers' | 'sales';
  label: string;
  detail?: string;
  href: string;
  icon: LucideIcon;
}

const SEARCH_DELAY_MS = 200;

const noChange = () => () => undefined;

/** Whether this computer shows ⌘ (Apple) or Ctrl for shortcuts; Ctrl on the server. */
export function useShortcutKey(): string {
  return useSyncExternalStore(
    noChange,
    () => (/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl'),
    () => 'Ctrl',
  );
}

/**
 * Search everything from the top bar, or with ⌘K / Ctrl+K anywhere: the
 * screens this user may open, the quick actions, and products, customers and
 * sales by name, code or number. Arrows move, Enter opens, Escape closes.
 */
export function CommandPalette({
  user,
  open,
  onOpenChange,
}: {
  user: AuthUser;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations();
  const router = useRouter();
  const listId = useId();
  const [query, setQuery] = useState('');
  // Results from the API, with the text they were found for.
  const [found, setFound] = useState<{ text: string; entries: Entry[] }>({ text: '', entries: [] });
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);

  const fixed = useMemo<Entry[]>(() => {
    const actions: Entry[] = [
      ...(hasPermission(user, PERMISSIONS.SALE_CREATE)
        ? [
            {
              key: 'a-pos',
              group: 'actions' as const,
              label: t('palette.openPos'),
              href: '/pos',
              icon: ShoppingBag,
            },
          ]
        : []),
      ...(hasPermission(user, PERMISSIONS.CATALOG_MANAGE)
        ? [
            {
              key: 'a-product',
              group: 'actions' as const,
              label: t('palette.newProduct'),
              href: '/products/new',
              icon: PackagePlus,
            },
          ]
        : []),
      ...(hasPermission(user, PERMISSIONS.TRANSFER_REQUEST)
        ? [
            {
              key: 'a-transfer',
              group: 'actions' as const,
              label: t('palette.newTransfer'),
              href: '/transfers/new',
              icon: ArrowLeftRight,
            },
          ]
        : []),
      ...(hasPermission(user, PERMISSIONS.PURCHASE_ORDER)
        ? [
            {
              key: 'a-order',
              group: 'actions' as const,
              label: t('palette.newOrder'),
              href: '/purchases/orders/new',
              icon: ShoppingCart,
            },
          ]
        : []),
    ];
    const pages: Entry[] = navGroupsFor(user).flatMap((group) =>
      group.items.map((item) => ({
        key: `p-${item.href}`,
        group: 'pages' as const,
        label: t(`nav.${item.labelKey}`),
        detail: group.labelKey ? t(`nav.${group.labelKey}`) : undefined,
        href: item.href,
        icon: item.icon,
      })),
    );
    return [...actions, ...pages];
  }, [user, t]);

  const text = query.trim();
  const shown = useMemo(() => {
    const needle = text.toLowerCase();
    const matching = needle
      ? fixed.filter(
          (entry) =>
            entry.label.toLowerCase().includes(needle) ||
            (entry.detail ?? '').toLowerCase().includes(needle),
        )
      : fixed.filter((entry) => entry.group === 'actions');
    return [...matching.slice(0, 8), ...(found.text === text ? found.entries : [])];
  }, [fixed, found, text]);

  // Products, customers and sales from the API, a moment after typing stops.
  useEffect(() => {
    if (text.length < 2) {
      return;
    }
    let current = true;
    const timer = setTimeout(async () => {
      const seesSales = hasPermission(user, PERMISSIONS.SALE_VIEW);
      const [products, customers, sales] = await Promise.all([
        hasPermission(user, PERMISSIONS.CATALOG_VIEW)
          ? browserApi
              .GET('/api/v1/catalog/variants/search', { params: { query: { q: text, limit: 20 } } })
              .catch(() => null)
          : null,
        hasPermission(user, PERMISSIONS.CUSTOMER_VIEW)
          ? browserApi
              .GET('/api/v1/customers', { params: { query: { search: text, pageSize: 5 } } })
              .catch(() => null)
          : null,
        seesSales && /\d/.test(text)
          ? browserApi
              .GET('/api/v1/sales', { params: { query: { search: text, pageSize: 5 } } })
              .catch(() => null)
          : null,
      ]);
      if (!current) {
        return;
      }
      const seen = new Set<string>();
      const productEntries: Entry[] = [];
      for (const hit of products?.data?.variants ?? []) {
        if (seen.has(hit.product.id) || productEntries.length >= 5) {
          continue;
        }
        seen.add(hit.product.id);
        productEntries.push({
          key: `pr-${hit.product.id}`,
          group: 'products',
          label: hit.product.name,
          detail: hit.product.code,
          href: `/products/${hit.product.id}`,
          icon: Package,
        });
      }
      setFound({
        text,
        entries: [
          ...productEntries,
          ...(customers?.data?.items ?? []).map((row) => ({
            key: `c-${row.id}`,
            group: 'customers' as const,
            label: row.name,
            detail: `${row.code}, ${row.phone}`,
            href: `/customers/${row.id}`,
            icon: Contact,
          })),
          ...(sales?.data?.items ?? []).map((row) => ({
            key: `s-${row.id}`,
            group: 'sales' as const,
            label: row.number,
            detail: row.location.name,
            href: `/sales/${row.id}`,
            icon: ReceiptText,
          })),
        ],
      });
    }, SEARCH_DELAY_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [text, user]);

  useEffect(() => {
    listRef.current
      ?.querySelector(`[data-index="${active}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  function go(entry: Entry | undefined) {
    if (!entry) {
      return;
    }
    onOpenChange(false);
    setQuery('');
    router.push(entry.href);
  }

  const groups = ['actions', 'pages', 'products', 'customers', 'sales'] as const;

  return (
    <RadixDialog.Root
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) {
          setQuery('');
        }
      }}
    >
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-50 bg-black/40 data-[state=open]:animate-fade-in" />
        <RadixDialog.Content
          aria-describedby={undefined}
          className="fixed top-20 left-1/2 z-50 flex max-h-128 w-full max-w-xl -translate-x-1/2 flex-col overflow-hidden rounded-xl bg-surface shadow-overlay data-[state=open]:animate-fade-in max-md:inset-0 max-md:max-h-none max-md:max-w-none max-md:translate-none max-md:rounded-none max-md:pt-[env(safe-area-inset-top)]"
        >
          <RadixDialog.Title className="sr-only">{t('palette.title')}</RadixDialog.Title>
          <div className="flex items-center gap-2 border-b border-border px-3">
            <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <input
              autoFocus
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setActive(0);
              }}
              onKeyDown={(event) => {
                if (event.key === 'ArrowDown') {
                  event.preventDefault();
                  setActive((index) => Math.min(index + 1, shown.length - 1));
                } else if (event.key === 'ArrowUp') {
                  event.preventDefault();
                  setActive((index) => Math.max(index - 1, 0));
                } else if (event.key === 'Enter') {
                  event.preventDefault();
                  go(shown[active]);
                }
              }}
              placeholder={t('palette.placeholder')}
              aria-label={t('palette.title')}
              role="combobox"
              aria-expanded
              aria-controls={listId}
              aria-activedescendant={shown[active] ? `${listId}-${active}` : undefined}
              className="h-14 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
            />
            <RadixDialog.Close className="-mr-1 h-11 px-2 font-medium text-link md:hidden">
              {t('common.cancel')}
            </RadixDialog.Close>
          </div>
          <ul
            ref={listRef}
            id={listId}
            role="listbox"
            className="min-h-0 flex-1 overflow-y-auto p-2"
          >
            {shown.length === 0 ? (
              <li className="px-3 py-8 text-center text-muted-foreground">
                {text.length < 2 ? t('palette.typeMore') : t('palette.nothing', { text })}
              </li>
            ) : (
              groups.map((group) => {
                const entries = shown
                  .map((entry, index) => ({ entry, index }))
                  .filter(({ entry }) => entry.group === group);
                if (entries.length === 0) {
                  return null;
                }
                return (
                  <li key={group} role="presentation" className="mb-1 last:mb-0">
                    <p className="px-2 pt-2 pb-1 text-xs font-medium text-muted-foreground">
                      {t(`palette.groups.${group}`)}
                    </p>
                    <ul role="presentation">
                      {entries.map(({ entry, index }) => {
                        const Icon = entry.icon;
                        return (
                          <li
                            key={entry.key}
                            id={`${listId}-${index}`}
                            data-index={index}
                            role="option"
                            aria-selected={index === active}
                            onMouseMove={() => setActive(index)}
                            onClick={() => go(entry)}
                            className={cn(
                              'flex cursor-pointer items-center gap-3 rounded-md px-2 py-3 transition-colors md:py-2 duration-150 ease-standard',
                              index === active ? 'bg-surface-hover' : 'bg-transparent',
                            )}
                          >
                            <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                            <span className="min-w-0 flex-1 truncate">{entry.label}</span>
                            {entry.detail ? (
                              <span className="truncate text-xs text-muted-foreground tabular-nums">
                                {entry.detail}
                              </span>
                            ) : null}
                            {index === active ? (
                              <CornerDownLeft
                                className="size-3.5 shrink-0 text-muted-foreground"
                                aria-hidden
                              />
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                  </li>
                );
              })
            )}
          </ul>
          <p className="border-t border-border px-3 py-2 text-xs text-muted-foreground max-md:hidden">
            {t('palette.hint')}
          </p>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
