import { hasPermission, PERMISSIONS } from '@bag-erp/shared';
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { PageHeader } from '@/components/ui/page-header';
import { loadStockLocations, locationsWhere } from '@/features/inventory/stock-locations';
import { loadSupplierChoices } from '@/features/purchasing/load';
import { PurchaseOrderForm } from '@/features/purchasing/purchase-order-form';
import { serverApi } from '@/lib/api';
import { requireUser } from '@/lib/session';

const UUID = /^[0-9a-f-]{36}$/i;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('purchasing');
  return { title: t('editOrder') };
}

export default async function EditPurchaseOrderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [t, me, api, { id }] = await Promise.all([
    getTranslations('purchasing'),
    requireUser(),
    serverApi(),
    params,
  ]);
  if (!hasPermission(me, PERMISSIONS.PURCHASE_ORDER)) {
    return <AccessDenied />;
  }
  if (!UUID.test(id)) {
    notFound();
  }
  const { data: order } = await api.GET('/api/v1/purchase-orders/{id}', {
    params: { path: { id } },
  });
  if (!order) {
    notFound();
  }
  if (!order.can.edit) {
    redirect(`/purchases/orders/${id}`);
  }
  const [suppliers, places] = await Promise.all([
    loadSupplierChoices(api),
    loadStockLocations(api),
  ]);
  return (
    <>
      <PageHeader title={t('editOrderNumber', { number: order.number })} />
      <PurchaseOrderForm
        suppliers={suppliers}
        locations={locationsWhere(me, PERMISSIONS.PURCHASE_ORDER, places)}
        order={order}
      />
    </>
  );
}
