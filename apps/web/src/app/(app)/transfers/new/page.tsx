import { hasPermission, locationsWithPermission, PERMISSIONS } from '@bag-erp/shared';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { PageHeader } from '@/components/ui/page-header';
import { loadStockLocations, locationsWhere } from '@/features/inventory/stock-locations';
import { TransferForm } from '@/features/transfers/transfer-form';
import { serverApi } from '@/lib/api';
import { requireUser } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('transfers');
  return { title: t('new') };
}

export default async function NewTransferPage() {
  const [t, me, api] = await Promise.all([
    getTranslations('transfers'),
    requireUser(),
    serverApi(),
  ]);
  if (!hasPermission(me, PERMISSIONS.TRANSFER_REQUEST)) {
    return <AccessDenied />;
  }
  const locations = await loadStockLocations(api);
  const mine = locationsWhere(me, PERMISSIONS.TRANSFER_REQUEST, locations);
  // Usually the warehouse sends to a store the user works at.
  const to = mine.find((place) => place.type === 'STORE') ?? mine[0];
  const from =
    locations.find((place) => place.type === 'WAREHOUSE' && place.id !== to?.id) ??
    locations.find((place) => place.id !== to?.id);
  return (
    <>
      <PageHeader title={t('new')} subtitle={t('newSubtitle')} />
      <TransferForm
        locations={locations}
        defaultFrom={from?.id ?? ''}
        defaultTo={to?.id ?? ''}
        approvesFrom={locationsWithPermission(me, PERMISSIONS.TRANSFER_APPROVE)}
      />
    </>
  );
}
