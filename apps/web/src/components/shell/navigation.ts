import { hasPermission, PERMISSIONS, type AuthUser, type Permission } from '@bag-erp/shared';

/** The menu sections a person has closed, comma-separated, kept for a year. */
export const NAV_CLOSED_COOKIE = 'nav-closed';

/** Reads the cookie's value into section keys. */
export function closedSections(value: string | undefined): string[] {
  return (value ?? '').split(',').filter((key) => /^[a-zA-Z]+$/.test(key));
}
import {
  Activity,
  ArrowLeftRight,
  BadgePercent,
  CalendarClock,
  Banknote,
  ChartBarBig,
  ChartNoAxesColumn,
  Warehouse,
  ReceiptText,
  ShoppingBag,
  Boxes,
  ClipboardList,
  Contact,
  MessageSquareText,
  Coins,
  Factory,
  PackageSearch,
  Undo2,
  PackageCheck,
  ShoppingCart,
  Truck,
  History,
  Barcode,
  Files,
  FileSpreadsheet,
  FolderTree,
  LayoutDashboard,
  Package,
  ScanBarcode,
  ScrollText,
  Settings,
  ShieldCheck,
  Tags,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { Messages } from 'next-intl';

type NavLabel = keyof Messages['nav'];

export interface NavItem {
  href: string;
  labelKey: NavLabel;
  icon: LucideIcon;
  /** Shown only to users holding this permission. Omitted: shown to everyone. */
  permission?: Permission;
}

export interface NavGroup {
  /** A heading above the group. Omitted for the first, unnamed group. */
  labelKey?: NavLabel;
  items: NavItem[];
}

/**
 * The main menu. Each milestone adds its screens here; an item is listed only
 * once its screen exists, so the menu never leads to an empty page.
 */
const NAV_GROUPS: NavGroup[] = [
  { items: [{ href: '/', labelKey: 'dashboard', icon: LayoutDashboard }] },
  {
    labelKey: 'salesGroup',
    items: [
      { href: '/pos', labelKey: 'pos', icon: ShoppingBag, permission: PERMISSIONS.SALE_CREATE },
      { href: '/sales', labelKey: 'sales', icon: ReceiptText, permission: PERMISSIONS.SALE_VIEW },
      {
        href: '/customers',
        labelKey: 'customers',
        icon: Contact,
        permission: PERMISSIONS.CUSTOMER_VIEW,
      },
      {
        href: '/customers/aging',
        labelKey: 'aging',
        icon: CalendarClock,
        permission: PERMISSIONS.CUSTOMER_VIEW,
      },
      {
        href: '/sms',
        labelKey: 'sms',
        icon: MessageSquareText,
        permission: PERMISSIONS.SMS_MANAGE,
      },
      {
        href: '/promotions',
        labelKey: 'promotions',
        icon: BadgePercent,
        permission: PERMISSIONS.PROMOTION_MANAGE,
      },
    ],
  },
  {
    labelKey: 'reportsGroup',
    items: [
      {
        href: '/reports/sales',
        labelKey: 'salesReport',
        icon: ChartNoAxesColumn,
        permission: PERMISSIONS.SALE_VIEW,
      },
      {
        href: '/reports/cash',
        labelKey: 'cashReport',
        icon: Banknote,
        permission: PERMISSIONS.SALE_VIEW,
      },
      {
        href: '/reports/stock',
        labelKey: 'stockReport',
        icon: Warehouse,
        permission: PERMISSIONS.STOCK_VIEW,
      },
      {
        href: '/reports/purchases',
        labelKey: 'purchaseReport',
        icon: ChartBarBig,
        permission: PERMISSIONS.COST_VIEW,
      },
    ],
  },
  {
    labelKey: 'stockGroup',
    items: [
      {
        href: '/inventory',
        labelKey: 'inventory',
        icon: Boxes,
        permission: PERMISSIONS.STOCK_VIEW,
      },
      {
        href: '/inventory/adjustments',
        labelKey: 'adjustments',
        icon: ClipboardList,
        permission: PERMISSIONS.STOCK_VIEW,
      },
      {
        href: '/inventory/counts',
        labelKey: 'counts',
        icon: ScanBarcode,
        permission: PERMISSIONS.STOCK_VIEW,
      },
      {
        href: '/transfers',
        labelKey: 'transfers',
        icon: ArrowLeftRight,
        permission: PERMISSIONS.TRANSFER_VIEW,
      },
      {
        href: '/production',
        labelKey: 'production',
        icon: Factory,
        permission: PERMISSIONS.STOCK_VIEW,
      },
      {
        href: '/inventory/history',
        labelKey: 'stockHistory',
        icon: History,
        permission: PERMISSIONS.STOCK_VIEW,
      },
      {
        href: '/inventory/value',
        labelKey: 'stockValue',
        icon: Coins,
        permission: PERMISSIONS.COST_VIEW,
      },
    ],
  },
  {
    labelKey: 'purchasingGroup',
    items: [
      {
        href: '/purchases/orders',
        labelKey: 'purchaseOrders',
        icon: ShoppingCart,
        permission: PERMISSIONS.PURCHASE_VIEW,
      },
      {
        href: '/purchases/receipts',
        labelKey: 'goodsReceipts',
        icon: PackageCheck,
        permission: PERMISSIONS.PURCHASE_VIEW,
      },
      {
        href: '/purchases/returns',
        labelKey: 'purchaseReturns',
        icon: Undo2,
        permission: PERMISSIONS.PURCHASE_VIEW,
      },
      {
        href: '/purchases/restock',
        labelKey: 'restock',
        icon: PackageSearch,
        permission: PERMISSIONS.PURCHASE_VIEW,
      },
      {
        href: '/purchases/suppliers',
        labelKey: 'suppliers',
        icon: Truck,
        permission: PERMISSIONS.PURCHASE_VIEW,
      },
    ],
  },
  {
    labelKey: 'catalogGroup',
    items: [
      {
        href: '/products',
        labelKey: 'products',
        icon: Package,
        permission: PERMISSIONS.CATALOG_VIEW,
      },
      {
        href: '/categories',
        labelKey: 'categories',
        icon: FolderTree,
        permission: PERMISSIONS.CATALOG_VIEW,
      },
      { href: '/catalog', labelKey: 'catalog', icon: Tags, permission: PERMISSIONS.CATALOG_VIEW },
      { href: '/labels', labelKey: 'labels', icon: Barcode, permission: PERMISSIONS.CATALOG_VIEW },
      { href: '/files', labelKey: 'files', icon: Files, permission: PERMISSIONS.CATALOG_MANAGE },
      {
        href: '/import-export',
        labelKey: 'importExport',
        icon: FileSpreadsheet,
        permission: PERMISSIONS.CATALOG_MANAGE,
      },
    ],
  },
  {
    labelKey: 'adminGroup',
    items: [
      { href: '/users', labelKey: 'users', icon: Users, permission: PERMISSIONS.USER_VIEW },
      { href: '/roles', labelKey: 'roles', icon: ShieldCheck, permission: PERMISSIONS.USER_VIEW },
      { href: '/audit', labelKey: 'audit', icon: ScrollText, permission: PERMISSIONS.AUDIT_VIEW },
      { href: '/system', labelKey: 'system', icon: Activity, permission: PERMISSIONS.SYSTEM_VIEW },
      {
        href: '/settings',
        labelKey: 'settings',
        icon: Settings,
        permission: PERMISSIONS.SETTINGS_MANAGE,
      },
    ],
  },
];

/** The menu as this user sees it. The API enforces the same permissions. */
export function navGroupsFor(user: Pick<AuthUser, 'grants'>): NavGroup[] {
  return NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => !item.permission || hasPermission(user, item.permission)),
  })).filter((group) => group.items.length > 0);
}

const matches = (pathname: string, href: string) =>
  href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`);

/**
 * The menu item for this page: the one whose address matches most of it, so
 * /inventory/adjustments marks Adjustments, not Inventory as well.
 */
export function activeHref(pathname: string, groups: NavGroup[]): string | undefined {
  return groups
    .flatMap((group) => group.items.map((item) => item.href))
    .filter((href) => matches(pathname, href))
    .sort((a, b) => b.length - a.length)[0];
}
