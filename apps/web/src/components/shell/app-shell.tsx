'use client';

import { PanelLeft } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import { LanguageMenu } from './language-menu';
import { isActive, NAV_ITEMS } from './navigation';
import { ThemeMenu } from './theme-menu';

export const SIDEBAR_COOKIE = 'sidebar';

const DESKTOP_QUERY = '(min-width: 768px)';

function rememberCollapsed(collapsed: boolean): void {
  const value = collapsed ? 'collapsed' : 'expanded';
  document.cookie = `${SIDEBAR_COOKIE}=${value}; path=/; max-age=31536000; samesite=lax`;
}

/**
 * The frame around every screen: sidebar, top bar and the page area. On a
 * desktop the sidebar collapses to icons; on a phone it slides over the page.
 */
export function AppShell({
  initialCollapsed,
  children,
}: {
  initialCollapsed: boolean;
  children: React.ReactNode;
}) {
  const t = useTranslations();
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const [mobileOpen, setMobileOpen] = useState(false);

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
    <div className="flex min-h-dvh">
      {mobileOpen ? (
        <button
          type="button"
          aria-label={t('shell.closeMenu')}
          className="fixed inset-0 z-30 animate-fade-in bg-foreground/30 md:hidden"
          onClick={() => setMobileOpen(false)}
        />
      ) : null}

      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 flex w-60 flex-col border-r border-border bg-surface',
          'transition-[translate,width] duration-200 ease-standard',
          'md:sticky md:top-0 md:h-dvh md:translate-x-0',
          mobileOpen ? 'translate-x-0' : '-translate-x-full',
          collapsed && 'md:w-[60px]',
        )}
      >
        <div className="flex h-14 shrink-0 items-center gap-3 overflow-hidden border-b border-border px-3.5">
          <span
            aria-hidden
            className="flex size-8 shrink-0 items-center justify-center rounded-md bg-accent text-[13px] font-semibold text-accent-foreground"
          >
            BS
          </span>
          <span
            className={cn(
              'min-w-0 leading-tight whitespace-nowrap transition-opacity duration-150',
              collapsed && 'md:opacity-0',
            )}
          >
            <span className="block truncate font-semibold">{t('app.name')}</span>
            <span className="block truncate text-xs text-muted-foreground">{t('app.tagline')}</span>
          </span>
        </div>

        <nav aria-label={t('nav.label')} className="flex-1 overflow-x-hidden overflow-y-auto p-2">
          <ul className="space-y-0.5">
            {NAV_ITEMS.map(({ href, labelKey, icon: Icon }) => {
              const active = isActive(pathname, href);
              const label = t(`nav.${labelKey}`);
              return (
                <li key={href}>
                  <Link
                    href={href}
                    aria-current={active ? 'page' : undefined}
                    title={collapsed ? label : undefined}
                    onClick={() => setMobileOpen(false)}
                    className={cn(
                      'flex h-9 items-center gap-3 rounded-md px-3 whitespace-nowrap',
                      'transition-colors duration-150 ease-standard',
                      active
                        ? 'bg-accent-subtle font-medium text-accent'
                        : 'text-muted-foreground hover:bg-surface-muted hover:text-foreground',
                    )}
                  >
                    <Icon className="size-[18px] shrink-0" aria-hidden />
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
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b border-border bg-surface px-3">
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('shell.toggleSidebar')}
            onClick={toggleSidebar}
          >
            <PanelLeft aria-hidden />
          </Button>
          <div className="flex-1" />
          <LanguageMenu />
          <ThemeMenu />
        </header>

        <main className="flex-1 px-4 py-6 md:px-8">
          <div className="mx-auto w-full max-w-6xl">{children}</div>
        </main>
      </div>
    </div>
  );
}
