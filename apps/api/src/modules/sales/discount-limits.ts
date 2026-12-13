import { OWNER_ROLE_KEY, PERMISSIONS, type AuthUser, type DiscountLimit } from '@bag-erp/shared';
import type { PrismaService } from '../../prisma/prisma.service.js';

const UNLIMITED: DiscountLimit = { allowed: true, percent: null, amount: null };
const NONE: DiscountLimit = { allowed: false, percent: null, amount: null };

/** The larger of two limits in one dimension, where `null` means no limit. */
const looser = (a: string | null, b: string | null): string | null =>
  a === null || b === null ? null : Number(a) >= Number(b) ? a : b;

/**
 * How much discount this user may give on one sale at a location: from every
 * role that lets them give discounts there, the most generous in each of the
 * share and the amount. The owner has no limit.
 */
export async function discountLimitAt(
  prisma: PrismaService,
  user: AuthUser,
  locationId: string,
): Promise<DiscountLimit> {
  const roles = user.grants.filter(
    (grant) =>
      (grant.location === null || grant.location.id === locationId) &&
      grant.permissions.includes(PERMISSIONS.DISCOUNT_GIVE),
  );
  if (roles.length === 0) {
    return NONE;
  }
  if (roles.some((grant) => grant.role.key === OWNER_ROLE_KEY)) {
    return UNLIMITED;
  }
  const rows = await prisma.role.findMany({
    where: { key: { in: roles.map((grant) => grant.role.key) } },
    select: { maxDiscountPercent: true, maxDiscountAmount: true },
  });
  return rows.reduce<DiscountLimit>((limit, row, index) => {
    const percent = row.maxDiscountPercent?.toFixed(2) ?? null;
    const amount = row.maxDiscountAmount?.toFixed(2) ?? null;
    return index === 0
      ? { allowed: true, percent, amount }
      : {
          allowed: true,
          percent: looser(limit.percent, percent),
          amount: looser(limit.amount, amount),
        };
  }, UNLIMITED);
}
