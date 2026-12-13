import { hasGlobalPermission, hasPermission, PERMISSIONS } from '@bag-erp/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { CategoryEditor } from '@/features/catalog/category-editor';
import { serverApi } from '@/lib/api';
import { requireUser } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('categories');
  return { title: t('title') };
}

export default async function CategoryPage({ params }: { params: Promise<{ id: string }> }) {
  const [me, api, { id }] = await Promise.all([requireUser(), serverApi(), params]);
  if (!hasPermission(me, PERMISSIONS.CATALOG_VIEW)) {
    return <AccessDenied />;
  }

  const [found, all, products] = await Promise.all([
    api.GET('/api/v1/catalog/categories/{id}', { params: { path: { id } } }),
    api.GET('/api/v1/catalog/categories'),
    api.GET('/api/v1/catalog/products', {
      params: { query: { categoryId: id, status: 'all', pageSize: 100 } },
    }),
  ]);
  if (!found.data) {
    notFound();
  }

  return (
    <CategoryEditor
      // A fresh copy whenever the products in it change.
      key={`${found.data.id}:${found.data.productCount}`}
      category={found.data}
      categories={all.data?.categories ?? []}
      products={products.data?.items ?? []}
      editable={hasGlobalPermission(me, PERMISSIONS.CATALOG_MANAGE)}
    />
  );
}
