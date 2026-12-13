import { hasPermission, PERMISSIONS } from '@bag-erp/shared';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { PageHeader } from '@/components/ui/page-header';
import { StockDocumentForm } from '@/features/inventory/stock-document-form';
import { loadStockLocations, locationsWhere } from '@/features/inventory/stock-locations';
import { serverApi } from '@/lib/api';
import { requireUser } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('adjustments');
  return { title: t('newTitle') };
}

export default async function NewAdjustmentPage() {
  const [t, me, api] = await Promise.all([
    getTranslations('adjustments'),
    requireUser(),
    serverApi(),
  ]);
  if (!hasPermission(me, PERMISSIONS.STOCK_ADJUST)) {
    return <AccessDenied />;
  }
  const locations = locationsWhere(me, PERMISSIONS.STOCK_ADJUST, await loadStockLocations(api));
  if (locations.length === 0) {
    return <AccessDenied />;
  }

  return (
    <>
      <PageHeader title={t('newTitle')} subtitle={t('newSubtitle')} />
      <StockDocumentForm mode="adjust" locations={locations} />
    </>
  );
}
