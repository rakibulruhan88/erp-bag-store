import {
  type AuthUser,
  hasGlobalPermission,
  locationsWithPermission,
  PERMISSIONS,
} from '@bag-erp/shared';
import type { Prisma } from '../../generated/prisma/client.js';

/** Purchase documents this user may see: at the locations where they hold `purchase.view`. */
export function purchaseLocations(user: AuthUser): Prisma.StringFilter | undefined {
  const where = locationsWithPermission(user, PERMISSIONS.PURCHASE_VIEW);
  return where === 'all' ? undefined : { in: where };
}

/** Prices, bills and what is owed are cost information. */
export function seesPurchaseMoney(user: AuthUser): boolean {
  return (
    hasGlobalPermission(user, PERMISSIONS.COST_VIEW) ||
    hasGlobalPermission(user, PERMISSIONS.SUPPLIER_PAY)
  );
}

export const money = (value: Prisma.Decimal): string => value.toFixed(2);
export const dayOf = (value: Date): string => value.toISOString().slice(0, 10);
export const dateOf = (day: string): Date => new Date(`${day}T00:00:00.000Z`);

/** A bill is overdue once its due day has passed. */
export const dueAtOf = (dueDay: Date): Date => new Date(dueDay.getTime() + 24 * 60 * 60 * 1000);
