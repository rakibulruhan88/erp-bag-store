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
import { activeHref, NAV_CLOSED_COOKIE, navGroupsFor } from './navigation';
import { ThemeMenu } from './theme-menu';
import { UserMenu } from './user-menu';

export const SIDEBAR_COOKIE = 'sidebar';

const DESKTOP_QUERY = '(min-width: 768px)';

function rememberCollapsed(collapsed: boolean): void {
  const value = collapsed ? 'collapsed' : 'expanded';
  document.cookie = `${SIDEBAR_COOKIE}=${value}; path=/; max-age=31536000; samesite=lax`;
}

function rememberClosed(closed: Set<string>): void {
  const value = [...closed].join(',');
  document.cookie = `${NAV_CLOSED_COOKIE}=${value}; path=/; max-age=31536000; samesite=lax`;
}

/**
 * The frame around every screen: a black top bar across the window, the menu
 * on a grey rail under it, and the page beside the menu. On a desktop the menu
 * collapses to icons; on a phone it slides over the page.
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
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const shortcutKey = useShortcutKey();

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
    if (window.matchMedia(DESKTOP_QUERY).matches) {
      const next = !collapsed;
      setCollapsed(next);
      rememberCollapsed(next);
    } else {
      setMobileOpen((open) => !open);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-40 flex h-14 shrink-0 items-center gap-1 bg-topbar px-2 text-topbar-foreground md:px-3">
        <Button
          variant="topbar"
          size="icon"
          aria-label={t('shell.toggleSidebar')}
          onClick={toggleSidebar}
        >
          <PanelLeft aria-hidden />
        </Button>
        <Link href="/" className="ml-1 flex min-w-0 items-center gap-2.5 rounded-md py-1 pr-2">
          <BrandMark className="size-7" tone="topbar" />
          <span className="hidden max-w-48 truncate text-sm font-semibold sm:block">
            {brandName}
          </span>
        </Link>
        <div className="flex flex-1 justify-center px-2">
          <button
            type="button"
            onClick={() => setSearching(true)}
            aria-label={t('palette.title')}
            className="flex h-8 w-full max-w-md items-center gap-2 rounded-md bg-topbar-hover px-2.5 text-control text-topbar-foreground/70 transition-colors duration-150 ease-standard hover:text-topbar-foreground"
          >
            <Search className="size-4 shrink-0" aria-hidden />
            <span className="flex-1 truncate text-left max-sm:hidden">{t('palette.search')}</span>
            <kbd className="rounded-sm bg-topbar px-1.5 py-0.5 font-sans text-2xs font-medium max-sm:hidden">
              {shortcutKey} K
            </kbd>
          </button>
        </div>
        {hasPermission(user, PERMISSIONS.SALE_CREATE) ? (
          <Link
            href="/pos"
            title={t('palette.openPos')}
            className="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-control font-medium text-topbar-foreground transition-colors duration-150 ease-standard hover:bg-topbar-hover"
          >
            <ShoppingBag className="size-4" aria-hidden />
            <span className="max-lg:hidden">{t('palette.pos')}</span>
          </Link>
        ) : null}
        {hasPermission(user, PERMISSIONS.SALE_RETURN_LATE) ||
        hasPermission(user, PERMISSIONS.CREDIT_OVER_LIMIT) ? (
          <ApprovalNotices />
        ) : null}
        {hasPermission(user, PERMISSIONS.TRANSFER_VIEW) ? <TransferNotices /> : null}
        <LanguageMenu signedIn tone="topbar" />
        <ThemeMenu tone="topbar" saveToAccount />
        <UserMenu user={user} />
      </header>

      <CommandPalette user={user} open={searching} onOpenChange={setSearching} />

      <div className="flex flex-1">
        {mobileOpen ? (
          <button
            type="button"
            aria-label={t('shell.closeMenu')}
            className="fixed inset-0 top-14 z-20 animate-fade-in bg-black/40 md:hidden"
            onClick={() => setMobileOpen(false)}
          />
        ) : null}

        <aside
          className={cn(
            'fixed top-14 bottom-0 left-0 z-30 w-60 bg-nav',
            'transition-[translate,width] duration-200 ease-standard',
            'md:sticky md:h-[calc(100dvh-3.5rem)] md:shrink-0 md:translate-x-0',
            mobileOpen ? 'translate-x-0' : '-translate-x-full',
            collapsed && 'md:w-14',
          )}
        >
          <nav
            aria-label={t('nav.label')}
            className={cn(
              'scroll-quiet h-full overflow-x-hidden overflow-y-auto p-3',
              collapsed && 'md:scroll-hidden',
            )}
          >
            {groups.map((group, index) => {
              const key = group.labelKey;
              // The icon rail shows every item; the page in use keeps its section open.
              const holdsCurrent = group.items.some((item) => item.href === current);
              const open = !key || collapsed || holdsCurrent || !closed.has(key);
              const listId = key ? `nav-${key}` : undefined;
              return (
                <div key={key ?? index} className={index > 0 ? 'mt-3' : undefined}>
                  {key ? (
                    <button
                      type="button"
                      onClick={() => toggleSection(key)}
                      aria-expanded={open}
                      aria-controls={listId}
                      disabled={holdsCurrent}
                      tabIndex={collapsed ? -1 : undefined}
                      className={cn(
                        'group/section mb-0.5 flex h-7 w-full items-center gap-1 rounded-md px-2 text-left text-xs font-medium whitespace-nowrap text-muted-foreground',
                        'transition-[color,opacity] duration-150 ease-standard enabled:hover:text-foreground',
                        collapsed && 'md:pointer-events-none md:opacity-0',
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
                      {group.items.map(({ href, labelKey, icon: Icon }) => {
                        const active = href === current;
                        const label = t(`nav.${labelKey}`);
                        return (
                          <li key={href}>
                            <Link
                              href={href}
                              aria-current={active ? 'page' : undefined}
                              title={collapsed ? label : undefined}
                              onClick={() => setMobileOpen(false)}
                              className={cn(
                                'flex h-8 items-center gap-2.5 rounded-md px-2 font-medium whitespace-nowrap',
                                'transition-colors duration-150 ease-standard',
                                active
                                  ? 'bg-nav-active text-foreground'
                                  : 'text-foreground/75 hover:bg-nav-hover hover:text-foreground',
                              )}
                            >
                              <Icon
                                className={cn(
                                  'size-4.5 shrink-0',
                                  !active && 'text-muted-foreground',
                                )}
                                aria-hidden
                              />
                              <span
                                className={cn(
                                  'truncate transition-opacity duration-150',
                                  collapsed && 'md:opacity-0',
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

        <main className="min-w-0 flex-1 px-4 py-5 md:px-8 md:py-6">
          <div className="mx-auto w-full max-w-5xl">{children}</div>
        </main>
      </div>
    </div>
  );
}
