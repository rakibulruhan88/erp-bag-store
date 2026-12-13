import { hasPermission, PERMISSIONS } from '@bag-erp/shared';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { PageHeader } from '@/components/ui/page-header';
import { loadStockLocations, locationsWhere } from '@/features/inventory/stock-locations';
import { loadSupplierChoices } from '@/features/purchasing/load';
import { PurchaseOrderForm } from '@/features/purchasing/purchase-order-form';
import { RestockOrderForm } from '@/features/purchasing/restock-order-form';
import { serverApi } from '@/lib/api';
import { requireUser } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('purchasing');
  return { title: t('newOrder') };
}

export default async function NewPurchaseOrderPage({
  searchParams,
}: {
  searchParams: Promise<{ supplierId?: string; from?: string }>;
}) {
  const [t, me, api, params] = await Promise.all([
    getTranslations('purchasing'),
    requireUser(),
    serverApi(),
    searchParams,
  ]);
  if (!hasPermission(me, PERMISSIONS.PURCHASE_ORDER)) {
    return <AccessDenied />;
  }
  const [suppliers, places] = await Promise.all([
    loadSupplierChoices(api),
    loadStockLocations(api),
  ]);
  const locations = locationsWhere(me, PERMISSIONS.PURCHASE_ORDER, places);
  return (
    <>
      <PageHeader title={t('newOrder')} subtitle={t('newOrderSubtitle')} />
      {suppliers.length === 0 ? (
        <p className="text-muted-foreground">{t('addSupplierFirst')}</p>
      ) : params.from === 'restock' ? (
        <RestockOrderForm suppliers={suppliers} locations={locations} />
      ) : (
        <PurchaseOrderForm
          suppliers={suppliers}
          locations={locations}
          supplierId={params.supplierId}
        />
      )}
    </>
  );
}
