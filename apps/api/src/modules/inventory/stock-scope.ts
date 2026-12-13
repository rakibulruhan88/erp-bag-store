import { HttpStatus } from '@nestjs/common';
import {
  hasPermission,
  locationsWithPermission,
  PERMISSIONS,
  STOCK_LOCATION_TYPES,
  type AuthUser,
  type Permission,
  type StockLocation,
} from '@bag-erp/shared';
import { rejection } from '../../common/errors/reject.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { PrismaService } from '../../prisma/prisma.service.js';

/** The active locations that hold stock, warehouse first, then factory, then stores. */
export async function stockLocations(prisma: PrismaService): Promise<StockLocation[]> {
  const rows = await prisma.location.findMany({
    where: { isActive: true, type: { in: [...STOCK_LOCATION_TYPES] } },
    select: { id: true, code: true, name: true, type: true },
    orderBy: [{ type: 'asc' }, { code: 'asc' }],
  });
  const order = (type: string) => ['WAREHOUSE', 'FACTORY', 'STORE'].indexOf(type);
  return rows
    .map((row) => ({ ...row, type: row.type as StockLocation['type'] }))
    .sort((a, b) => order(a.type) - order(b.type) || a.code.localeCompare(b.code));
}

/** Refuses unless the user holds `permission` at this location. */
export function assertAt(user: AuthUser, permission: Permission, locationId: string): void {
  if (!hasPermission(user, permission, locationId)) {
    throw rejection(HttpStatus.FORBIDDEN, 'PERMISSION_DENIED', 'Not allowed at this location');
  }
}

/** A filter on `locationId` for rows this user may see the stock history of. */
export function visibleLocations(user: AuthUser): Prisma.StringFilter | undefined {
  const where = locationsWithPermission(user, PERMISSIONS.STOCK_VIEW);
  return where === 'all' ? undefined : { in: where };
}

/** The location, if it exists, is active and holds stock. */
export async function assertStockLocation(
  prisma: PrismaService,
  locationId: string,
): Promise<void> {
  const location = await prisma.location.findUnique({
    where: { id: locationId },
    select: { isActive: true, type: true },
  });
  if (!location || !location.isActive) {
    throw rejection(HttpStatus.BAD_REQUEST, 'LOCATION_NOT_FOUND', 'No such location');
  }
  if (!(STOCK_LOCATION_TYPES as readonly string[]).includes(location.type)) {
    throw rejection(
      HttpStatus.BAD_REQUEST,
      'LOCATION_HOLDS_NO_STOCK',
      'This location holds no stock',
    );
  }
}
