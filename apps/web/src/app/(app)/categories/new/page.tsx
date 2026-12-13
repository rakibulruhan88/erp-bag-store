import { hasGlobalPermission, PERMISSIONS } from '@bag-erp/shared';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { CategoryEditor } from '@/features/catalog/category-editor';
import { serverApi } from '@/lib/api';
import { requireUser } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('categories');
  return { title: t('newTitle') };
}

export default async function NewCategoryPage() {
  const [me, api] = await Promise.all([requireUser(), serverApi()]);
  if (!hasGlobalPermission(me, PERMISSIONS.CATALOG_MANAGE)) {
    return <AccessDenied />;
  }
  const categories = (await api.GET('/api/v1/catalog/categories')).data?.categories ?? [];

  return <CategoryEditor category={null} categories={categories} products={[]} editable />;
}
