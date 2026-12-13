import { hasPermission, PERMISSIONS } from '@bag-erp/shared';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { PageHeader } from '@/components/ui/page-header';
import { loadStockLocations, locationsWhere } from '@/features/inventory/stock-locations';
import { ProductionForm } from '@/features/purchasing/production-form';
import { serverApi } from '@/lib/api';
import { requireUser } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('production');
  return { title: t('new') };
}

export default async function NewProductionPage() {
  const [t, me, api] = await Promise.all([
    getTranslations('production'),
    requireUser(),
    serverApi(),
  ]);
  if (!hasPermission(me, PERMISSIONS.PRODUCTION_RECEIVE)) {
    return <AccessDenied />;
  }
  const locations = locationsWhere(
    me,
    PERMISSIONS.PRODUCTION_RECEIVE,
    await loadStockLocations(api),
  );
  return (
    <>
      <PageHeader title={t('new')} subtitle={t('newSubtitle')} />
      <ProductionForm locations={locations} seesCost={hasPermission(me, PERMISSIONS.COST_VIEW)} />
    </>
  );
}
