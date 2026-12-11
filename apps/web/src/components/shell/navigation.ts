import { Activity, LayoutDashboard, type LucideIcon } from 'lucide-react';
import type { Messages } from 'next-intl';

export interface NavItem {
  href: string;
  labelKey: keyof Messages['nav'];
  icon: LucideIcon;
}

/**
 * The main menu. Each milestone adds its screens here; an item is listed only
 * once its screen exists, so the menu never leads to an empty page.
 */
export const NAV_ITEMS: NavItem[] = [
  { href: '/', labelKey: 'dashboard', icon: LayoutDashboard },
  { href: '/system', labelKey: 'system', icon: Activity },
];

export function isActive(pathname: string, href: string): boolean {
  return href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`);
}
