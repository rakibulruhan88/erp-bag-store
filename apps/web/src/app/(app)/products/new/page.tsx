import { hasGlobalPermission, PERMISSIONS } from '@bag-erp/shared';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { ProductEditor } from '@/features/catalog/editor/product-editor';
import { loadCatalogOptions } from '@/features/catalog/load-options';
import { serverApi } from '@/lib/api';
import { requireUser } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('products');
  return { title: t('newTitle') };
}

export default async function NewProductPage() {
  const [me, api] = await Promise.all([requireUser(), serverApi()]);
  if (!hasGlobalPermission(me, PERMISSIONS.CATALOG_MANAGE)) {
    return <AccessDenied />;
  }

  return (
    <ProductEditor product={null} options={await loadCatalogOptions(api)} canManage canPrice />
  );
}
