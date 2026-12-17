'use client';

import { hasPermission, PERMISSIONS, type AuthUser } from '@bag-erp/shared';
import {
  ArrowLeftRight,
  CalendarDays,
  ChevronDown,
  Contact,
  ScanBarcode,
  Search,
  X,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Dialog as RadixDialog } from 'radix-ui';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import { LanguageMenu } from './language-menu';
import type { NavGroup } from './navigation';
import { ThemeMenu } from './theme-menu';
import { UserMenu } from './user-menu';

/** Every screen, for a phone: the day's jobs first, then the sections,
 * one open at a time. */
export function MobileMenu({
  user,
  groups,
  current,
  open,
  onOpenChange,
  onSearch,
}: {
  user: AuthUser;
  groups: NavGroup[];
  current: string | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSearch: () => void;
}) {
  const t = useTranslations();
  const close = () => onOpenChange(false);
  // Selling, sales and stock are tabs already; these are the next most used.
  const daily: Array<{ href: string; label: string; icon: LucideIcon }> = [
    ...(hasPermission(user, PERMISSIONS.CUSTOMER_VIEW)
      ? [{ href: '/customers', label: t('nav.customers'), icon: Contact }]
      : []),
    ...(hasPermission(user, PERMISSIONS.SALE_VIEW)
      ? [{ href: '/sales/day', label: t('salesList.daySummary'), icon: CalendarDays }]
      : []),
    ...(hasPermission(user, PERMISSIONS.TRANSFER_REQUEST)
      ? [{ href: '/transfers/new', label: t('palette.newTransfer'), icon: ArrowLeftRight }]
      : []),
    ...(hasPermission(user, PERMISSIONS.STOCK_VIEW)
      ? [{ href: '/inventory/counts', label: t('shell.takeStock'), icon: ScanBarcode }]
      : []),
  ];
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-50 bg-black/40 data-[state=open]:animate-fade-in lg:hidden" />
        <RadixDialog.Content
          aria-describedby={undefined}
          className="fixed inset-x-0 bottom-0 z-50 flex h-[88dvh] flex-col overflow-hidden rounded-t-2xl bg-background shadow-overlay data-[state=open]:animate-sheet-in lg:hidden"
        >
          <div className="flex items-center gap-2 p-3">
            <RadixDialog.Title className="sr-only">{t('nav.label')}</RadixDialog.Title>
            <button
              type="button"
              onClick={onSearch}
              className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-md bg-surface px-3 text-left text-base text-muted-foreground shadow-button"
            >
              <Search className="size-4.5 shrink-0" aria-hidden />
              <span className="truncate">{t('palette.search')}</span>
            </button>
            <RadixDialog.Close asChild>
              <Button variant="ghost" size="icon" aria-label={t('shell.closeMenu')}>
                <X aria-hidden />
              </Button>
            </RadixDialog.Close>
          </div>
          <nav
            aria-label={t('nav.label')}
            className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-3 pb-5"
          >
            {daily.length > 0 ? (
              <section>
                <h2 className="mb-2 px-1 text-muted-foreground">{t('shell.daily')}</h2>
                {/* One dark piece, like the frame, cut into the day's jobs. */}
                <ul className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-topbar-foreground/15">
                  {daily.map(({ href, label, icon: Icon }) => (
                    <li key={href} className="bg-topbar odd:last:col-span-2">
                      <Link
                        href={href}
                        onClick={close}
                        className="flex h-full min-h-24 flex-col justify-between gap-3 p-4 text-base leading-tight font-medium text-topbar-foreground transition-colors duration-150 ease-standard active:bg-topbar-hover"
                      >
                        <Icon className="size-6" aria-hidden />
                        {label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            <div className="border-t border-border">
              {groups
                .filter((group) => group.labelKey)
                .map((group) => (
                  <details
                    key={group.labelKey}
                    name="menu"
                    open={group.items.some((item) => item.href === current)}
                    className="group/section border-b border-border"
                  >
                    <summary className="flex h-13 cursor-pointer list-none items-center gap-3 px-1 text-base font-medium [&::-webkit-details-marker]:hidden">
                      <span className="flex-1">
                        {group.labelKey ? t(`nav.${group.labelKey}`) : null}
                      </span>
                      <ChevronDown
                        className="size-4.5 text-muted-foreground transition-transform duration-200 ease-standard group-open/section:rotate-180"
                        aria-hidden
                      />
                    </summary>
                    <ul className="pb-2">
                      {group.items.map(({ href, labelKey, icon: Icon }) => {
                        const active = href === current;
                        return (
                          <li key={href}>
                            <Link
                              href={href}
                              onClick={close}
                              aria-current={active ? 'page' : undefined}
                              className={cn(
                                'flex min-h-11 items-center gap-3 rounded-md px-2 py-2 transition-colors duration-150 ease-standard active:bg-foreground/5',
                                active && 'bg-foreground/5 font-medium text-link',
                              )}
                            >
                              <Icon
                                className={cn(
                                  'size-5 shrink-0',
                                  !active && 'text-muted-foreground',
                                )}
                                aria-hidden
                              />
                              {t(`nav.${labelKey}`)}
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  </details>
                ))}
            </div>
          </nav>
          <div className="flex items-center gap-1 bg-topbar px-2 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] text-topbar-foreground">
            <span className="min-w-0 flex-1">
              <UserMenu user={user} showName />
            </span>
            <LanguageMenu signedIn tone="topbar" />
            <ThemeMenu tone="topbar" saveToAccount />
          </div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
