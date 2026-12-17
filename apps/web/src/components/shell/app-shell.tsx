'use client';

import { hasPermission, PERMISSIONS, type AuthUser } from '@bag-erp/shared';
import { ChevronDown, PanelLeft, Search, ShoppingBag } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { BrandMark, useBrandName } from '@/components/brand';
import { Button } from '@/components/ui/button';
import { ApprovalNotices } from '@/features/approvals/approval-notices';
import { TransferNotices } from '@/features/transfers/transfer-notices';
import { cn } from '@/lib/cn';
import { CommandPalette, useShortcutKey } from './command-palette';
import { LanguageMenu } from './language-menu';
import { MobileMenu } from './mobile-menu';
import { activeHref, NAV_CLOSED_COOKIE, navGroupsFor } from './navigation';
import { TabBar } from './tab-bar';
import { ThemeMenu } from './theme-menu';
import { UserMenu } from './user-menu';

export const SIDEBAR_COOKIE = 'sidebar';

function rememberCollapsed(collapsed: boolean): void {
  const value = collapsed ? 'collapsed' : 'expanded';
  document.cookie = `${SIDEBAR_COOKIE}=${value}; path=/; max-age=31536000; samesite=lax`;
}

function rememberClosed(closed: Set<string>): void {
  const value = [...closed].join(',');
  document.cookie = `${NAV_CLOSED_COOKIE}=${value}; path=/; max-age=31536000; samesite=lax`;
}

/**
 * The frame around every screen: one dark piece down the side and across the
 * top, with the page set into it. On a phone or tablet the side goes away: the screens
 * used all day sit in a tab bar under the thumb, the rest in a menu sheet.
 */
export function AppShell({
  user,
  initialCollapsed,
  initialClosed,
  children,
}: {
  user: AuthUser;
  initialCollapsed: boolean;
  /** Menu sections the person closed before; every other one is open. */
  initialClosed: string[];
  children: React.ReactNode;
}) {
  const t = useTranslations();
  const brandName = useBrandName();
  const pathname = usePathname();
  const groups = navGroupsFor(user);
  const current = activeHref(pathname, groups);
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const [closed, setClosed] = useState(() => new Set(initialClosed));
  const [menuOpen, setMenuOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const shortcutKey = useShortcutKey();
  const sells = hasPermission(user, PERMISSIONS.SALE_CREATE);

  // ⌘K or Ctrl+K opens the search from anywhere.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSearching(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  function toggleSection(key: string) {
    setClosed((before) => {
      const next = new Set(before);
      if (!next.delete(key)) {
        next.add(key);
      }
      rememberClosed(next);
      return next;
    });
  }

  function toggleSidebar() {
    const next = !collapsed;
    setCollapsed(next);
    rememberCollapsed(next);
  }

  return (
    <div className="flex min-h-dvh bg-topbar">
      <aside
        className={cn(
          'sticky top-0 hidden h-dvh shrink-0 flex-col text-topbar-foreground lg:flex',
          'transition-[width] duration-200 ease-standard',
          collapsed ? 'w-16' : 'w-62',
        )}
      >
        <Link
          href="/"
          className="mx-3 flex h-16 shrink-0 items-center gap-3 overflow-hidden rounded-md px-1"
        >
          <BrandMark className="size-8" tone="topbar" />
          <span className={cn('truncate text-base font-semibold', collapsed && 'opacity-0')}>
            {brandName}
          </span>
        </Link>
        {sells ? (
          <Link
            href="/pos"
            title={t('palette.openPos')}
            className="mx-3 mb-3 flex h-10 shrink-0 items-center gap-3 overflow-hidden rounded-md bg-topbar-foreground px-2.75 font-medium whitespace-nowrap text-topbar transition-opacity duration-150 ease-standard hover:opacity-90"
          >
            <ShoppingBag className="size-4.5 shrink-0" aria-hidden />
            <span className={cn(collapsed && 'opacity-0')}>{t('nav.pos')}</span>
          </Link>
        ) : null}
        <nav
          aria-label={t('nav.label')}
          className={cn(
            'scroll-quiet min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-3 pb-4',
            collapsed && 'scroll-hidden',
          )}
        >
          {groups.map((group, index) => {
            const key = group.labelKey;
            // The counter has its own button above.
            const items = group.items.filter((item) => item.href !== '/pos');
            if (items.length === 0) {
              return null;
            }
            // The icon rail shows every item; the page in use keeps its section open.
            const holdsCurrent = items.some((item) => item.href === current);
            const open = !key || collapsed || holdsCurrent || !closed.has(key);
            const listId = key ? `nav-${key}` : undefined;
            return (
              <div key={key ?? index} className={index > 0 ? 'mt-4' : undefined}>
                {key ? (
                  <button
                    type="button"
                    onClick={() => toggleSection(key)}
                    aria-expanded={open}
                    aria-controls={listId}
                    disabled={holdsCurrent}
                    tabIndex={collapsed ? -1 : undefined}
                    className={cn(
                      'group/section mb-1 flex h-7 w-full items-center gap-1 rounded-md px-2.5 text-left text-xs whitespace-nowrap text-topbar-foreground/70',
                      'transition-[color,opacity] duration-150 ease-standard enabled:hover:text-topbar-foreground',
                      collapsed && 'pointer-events-none opacity-0',
                    )}
                  >
                    <span className="flex-1 truncate">{t(`nav.${key}`)}</span>
                    {holdsCurrent ? null : (
                      <ChevronDown
                        aria-hidden
                        className={cn(
                          'size-3.5 shrink-0 opacity-0 transition-[rotate,opacity] duration-200 ease-standard group-hover/section:opacity-100 group-focus-visible/section:opacity-100',
                          !open && '-rotate-90 opacity-100',
                        )}
                      />
                    )}
                  </button>
                ) : null}
                <div
                  className={cn(
                    'grid transition-[grid-template-rows,opacity] duration-200 ease-standard',
                    open ? 'rows-open' : 'rows-closed opacity-0',
                  )}
                >
                  <ul id={listId} inert={!open} className="min-h-0 space-y-0.5 overflow-hidden">
                    {items.map(({ href, labelKey, icon: Icon }) => {
                      const active = href === current;
                      const label = t(`nav.${labelKey}`);
                      return (
                        <li key={href}>
                          <Link
                            href={href}
                            aria-current={active ? 'page' : undefined}
                            title={collapsed ? label : undefined}
                            className={cn(
                              'flex h-9 items-center gap-3 rounded-md px-2.75 whitespace-nowrap',
                              'transition-colors duration-150 ease-standard',
                              active
                                ? 'bg-topbar-hover font-medium text-topbar-foreground'
                                : 'text-topbar-foreground/80 hover:bg-topbar-hover/60 hover:text-topbar-foreground',
                            )}
                          >
                            <Icon className="size-4.5 shrink-0" aria-hidden />
                            <span
                              className={cn(
                                'truncate transition-opacity duration-150',
                                collapsed && 'opacity-0',
                              )}
                            >
                              {label}
                            </span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </div>
            );
          })}
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-40 shrink-0 bg-topbar pt-[env(safe-area-inset-top)] text-topbar-foreground">
          <div className="flex h-14 items-center gap-0.5 px-2 lg:h-16 lg:gap-1 lg:pr-5 lg:pl-0">
            <Link
              href="/"
              aria-label={brandName}
              className="flex h-11 min-w-0 flex-1 items-center gap-2.5 rounded-md px-2 lg:hidden"
            >
              <BrandMark className="size-8" tone="topbar" />
              <span className="truncate text-base font-semibold">{brandName}</span>
            </Link>
            <Button
              variant="topbar"
              size="icon"
              aria-label={t('shell.toggleSidebar')}
              onClick={toggleSidebar}
              className="max-lg:hidden"
            >
              <PanelLeft aria-hidden />
            </Button>
            <button
              type="button"
              onClick={() => setSearching(true)}
              aria-label={t('palette.title')}
              className="flex h-9 w-full max-w-md items-center gap-2 rounded-md bg-topbar-hover px-3 text-control text-topbar-foreground/70 transition-colors duration-150 ease-standard hover:text-topbar-foreground max-lg:hidden"
            >
              <Search className="size-4 shrink-0" aria-hidden />
              <span className="flex-1 truncate text-left">{t('palette.search')}</span>
              <kbd className="rounded-sm bg-topbar px-1.5 font-sans text-2xs font-medium">
                {shortcutKey} K
              </kbd>
            </button>
            <span className="flex-1 max-lg:hidden" />
            <Button
              variant="topbar"
              size="icon"
              aria-label={t('palette.title')}
              onClick={() => setSearching(true)}
              className="lg:hidden"
            >
              <Search aria-hidden />
            </Button>
            {hasPermission(user, PERMISSIONS.SALE_RETURN_LATE) ||
            hasPermission(user, PERMISSIONS.CREDIT_OVER_LIMIT) ? (
              <ApprovalNotices />
            ) : null}
            {hasPermission(user, PERMISSIONS.TRANSFER_VIEW) ? <TransferNotices /> : null}
            <span className="flex items-center max-lg:hidden">
              <LanguageMenu signedIn tone="topbar" />
              <ThemeMenu tone="topbar" saveToAccount />
              <UserMenu user={user} />
            </span>
          </div>
        </header>

        {/* The page's rounded corner stays put under the header as it scrolls. */}
        <div aria-hidden className="pointer-events-none sticky top-16 z-30 h-0 max-lg:hidden">
          <div className="frame-corner size-4 bg-topbar" />
        </div>

        <main className="min-w-0 flex-1 bg-background px-3 pt-5 sm:px-5 pb-[calc(6rem+env(safe-area-inset-bottom))] max-lg:rounded-t-2xl lg:rounded-tl-2xl lg:px-6 lg:py-8 xl:px-8">
          <div className="mx-auto w-full max-w-7xl">{children}</div>
        </main>
      </div>

      <CommandPalette user={user} open={searching} onOpenChange={setSearching} />
      <TabBar user={user} current={current} menuOpen={menuOpen} onMenu={() => setMenuOpen(true)} />
      <MobileMenu
        user={user}
        groups={groups}
        current={current}
        open={menuOpen}
        onOpenChange={setMenuOpen}
        onSearch={() => {
          setMenuOpen(false);
          setSearching(true);
        }}
      />
    </div>
  );
}
