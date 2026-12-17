'use client';

import { hasPermission, PERMISSIONS, type AuthUser } from '@bag-erp/shared';
import { Boxes, House, Menu, ReceiptText, ShoppingBag, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/cn';

const TAB =
  'flex h-16 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-xs transition-colors duration-150 ease-standard';

/**
 * The phone's main menu, under the thumb: home, sales, the counter in the
 * middle, stock, and everything else behind Menu. A person sees only the
 * tabs they may open.
 */
export function TabBar({
  user,
  current,
  menuOpen,
  onMenu,
}: {
  user: AuthUser;
  current: string | undefined;
  menuOpen: boolean;
  onMenu: () => void;
}) {
  const t = useTranslations();
  const tab = (href: string, label: string, Icon: LucideIcon) => {
    const active = current === href && !menuOpen;
    return (
      <Link
        href={href}
        aria-current={active ? 'page' : undefined}
        className={cn(TAB, active ? 'font-medium text-link' : 'text-muted-foreground')}
      >
        <Icon className="size-5.5" aria-hidden />
        <span className="max-w-full truncate">{label}</span>
      </Link>
    );
  };

  return (
    <nav
      aria-label={t('nav.label')}
      className="fixed inset-x-0 bottom-0 z-40 flex border-t border-border bg-surface px-1 pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      {tab('/', t('shell.tabs.home'), House)}
      {hasPermission(user, PERMISSIONS.SALE_VIEW)
        ? tab('/sales', t('nav.sales'), ReceiptText)
        : null}
      {hasPermission(user, PERMISSIONS.SALE_CREATE) ? (
        <Link href="/pos" className={cn(TAB, 'font-medium text-foreground')}>
          <span className="flex h-8 w-14 items-center justify-center rounded-lg bg-accent text-accent-foreground">
            <ShoppingBag className="size-5" aria-hidden />
          </span>
          <span className="max-w-full truncate">{t('shell.tabs.sell')}</span>
        </Link>
      ) : null}
      {hasPermission(user, PERMISSIONS.STOCK_VIEW)
        ? tab('/inventory', t('nav.stockGroup'), Boxes)
        : null}
      <button
        type="button"
        onClick={onMenu}
        aria-expanded={menuOpen}
        className={cn(TAB, menuOpen ? 'font-medium text-link' : 'text-muted-foreground')}
      >
        <Menu className="size-5.5" aria-hidden />
        {t('shell.tabs.menu')}
      </button>
    </nav>
  );
}
