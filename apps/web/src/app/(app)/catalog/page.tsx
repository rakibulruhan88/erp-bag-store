import { hasGlobalPermission, hasPermission, PERMISSIONS } from '@bag-erp/shared';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { PageHeader } from '@/components/ui/page-header';
import { MasterList } from '@/features/catalog/master-list';
import { serverApi } from '@/lib/api';
import { requireUser } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('catalogData');
  return { title: t('title') };
}

export default async function BrandsAndOptionsPage() {
  const [t, me, api] = await Promise.all([
    getTranslations('catalogData'),
    requireUser(),
    serverApi(),
  ]);
  if (!hasPermission(me, PERMISSIONS.CATALOG_VIEW)) {
    return <AccessDenied />;
  }

  const [brands, attributes] = await Promise.all([
    api.GET('/api/v1/catalog/brands'),
    api.GET('/api/v1/catalog/attributes'),
  ]);
  const options = attributes.data?.attributes ?? [];
  const editable = hasGlobalPermission(me, PERMISSIONS.CATALOG_MANAGE);

  return (
    <>
      <PageHeader title={t('title')} subtitle={editable ? t('subtitle') : t('readOnly')} />

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <MasterList
          title={t('brands')}
          resource={{ type: 'brand' }}
          items={brands.data?.brands ?? []}
          editable={editable}
        />
        <MasterList
          title={t('colors')}
          resource={{ type: 'attribute', kind: 'COLOR' }}
          items={options.filter((item) => item.kind === 'COLOR')}
          editable={editable}
        />
        <MasterList
          title={t('sizes')}
          resource={{ type: 'attribute', kind: 'SIZE' }}
          items={options.filter((item) => item.kind === 'SIZE')}
          editable={editable}
        />
        <MasterList
          title={t('materials')}
          resource={{ type: 'attribute', kind: 'MATERIAL' }}
          items={options.filter((item) => item.kind === 'MATERIAL')}
          editable={editable}
        />
      </div>
    </>
  );
}
