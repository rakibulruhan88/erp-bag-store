import { hasGlobalPermission, hasPermission, PERMISSIONS } from '@bag-erp/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { ProductEditor } from '@/features/catalog/editor/product-editor';
import { loadCatalogOptions } from '@/features/catalog/load-options';
import { serverApi } from '@/lib/api';
import { requireUser } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('products');
  return { title: t('title') };
}

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const [me, api, { id }] = await Promise.all([requireUser(), serverApi(), params]);
  if (!hasPermission(me, PERMISSIONS.CATALOG_VIEW)) {
    return <AccessDenied />;
  }

  const seesStock = hasPermission(me, PERMISSIONS.STOCK_VIEW);
  const [found, options, stock] = await Promise.all([
    api.GET('/api/v1/catalog/products/{id}', { params: { path: { id } } }),
    loadCatalogOptions(api),
    seesStock
      ? api.GET('/api/v1/inventory/products/{id}', { params: { path: { id } } })
      : Promise.resolve(null),
  ]);
  if (!found.data) {
    notFound();
  }

  // What the page offers. The API checks each of these again.
  return (
    <ProductEditor
      product={found.data}
      options={options}
      canManage={hasGlobalPermission(me, PERMISSIONS.CATALOG_MANAGE)}
      canPrice={hasGlobalPermission(me, PERMISSIONS.PRICE_UPDATE)}
      stock={stock?.data ?? null}
    />
  );
}
