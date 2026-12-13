import 'server-only';
import type { ApiClient } from '@bag-erp/api-client';
import type { SupplierChoice } from './purchase-order-form';

/** Active suppliers for a choice list. */
export async function loadSupplierChoices(api: ApiClient): Promise<SupplierChoice[]> {
  const { data } = await api.GET('/api/v1/suppliers', {
    params: { query: { status: 'active', pageSize: 100 } },
  });
  return (data?.items ?? []).map(({ id, code, name }) => ({ id, code, name }));
}
