import 'server-only';
import {
  locationsWithPermission,
  type AuthUser,
  type Permission,
  type StockLocation,
} from '@bag-erp/shared';
import type { ApiClient } from '@bag-erp/api-client';

/** Every location that holds stock, read from the levels list. */
export async function loadStockLocations(api: ApiClient): Promise<StockLocation[]> {
  const { data } = await api.GET('/api/v1/inventory/levels', {
    params: { query: { pageSize: 1 } },
  });
  return data?.locations ?? [];
}

/** The stock-holding locations where this user holds `permission`. */
export function locationsWhere(
  user: AuthUser,
  permission: Permission,
  locations: StockLocation[],
): StockLocation[] {
  const where = locationsWithPermission(user, permission);
  return where === 'all' ? locations : locations.filter((location) => where.includes(location.id));
}
