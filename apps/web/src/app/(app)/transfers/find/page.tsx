import { hasPermission, PERMISSIONS } from '@bag-erp/shared';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { PageHeader } from '@/components/ui/page-header';
import { loadStockLocations, locationsWhere } from '@/features/inventory/stock-locations';
import { FindInStores } from '@/features/transfers/find-in-stores';
import { serverApi } from '@/lib/api';
import { requireUser } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('transfers');
  return { title: t('find') };
}

export default async function FindInStoresPage() {
  const [t, me, api] = await Promise.all([
    getTranslations('transfers'),
    requireUser(),
    serverApi(),
  ]);
  const stores = locationsWhere(
    me,
    PERMISSIONS.TRANSFER_REQUEST,
    await loadStockLocations(api),
  ).filter((place) => place.type === 'STORE');
  if (!hasPermission(me, PERMISSIONS.TRANSFER_REQUEST) || stores.length === 0) {
    return <AccessDenied />;
  }
  return (
    <>
      <PageHeader title={t('find')} subtitle={t('findSubtitle')} />
      <FindInStores myStores={stores} />
    </>
  );
}
