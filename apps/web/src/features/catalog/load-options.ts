import 'server-only';
import type { ApiClient } from '@bag-erp/api-client';
import type { CatalogOptions } from './options';

/** The lists every product form chooses from, fetched together. */
export async function loadCatalogOptions(api: ApiClient): Promise<CatalogOptions> {
  const [categories, brands, attributes] = await Promise.all([
    api.GET('/api/v1/catalog/categories'),
    api.GET('/api/v1/catalog/brands'),
    api.GET('/api/v1/catalog/attributes'),
  ]);
  return {
    categories: categories.data?.categories ?? [],
    brands: brands.data?.brands ?? [],
    attributes: attributes.data?.attributes ?? [],
  };
}
