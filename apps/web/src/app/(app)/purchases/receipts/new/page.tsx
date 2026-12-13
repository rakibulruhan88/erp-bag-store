import { hasPermission, PERMISSIONS } from '@bag-erp/shared';
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { PageHeader } from '@/components/ui/page-header';
import { loadStockLocations, locationsWhere } from '@/features/inventory/stock-locations';
import { loadSupplierChoices } from '@/features/purchasing/load';
import { ReceiveForm } from '@/features/purchasing/receive-form';
import { serverApi } from '@/lib/api';
import { requireUser } from '@/lib/session';

const UUID = /^[0-9a-f-]{36}$/i;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('purchasing');
  return { title: t('receiveGoods') };
}

/** `?order=<id>` receives against that order; without it, directly from a supplier. */
export default async function ReceiveGoodsPage({
  searchParams,
}: {
  searchParams: Promise<{ order?: string }>;
}) {
  const [t, me, api, params] = await Promise.all([
    getTranslations('purchasing'),
    requireUser(),
    serverApi(),
    searchParams,
  ]);
  if (!hasPermission(me, PERMISSIONS.PURCHASE_RECEIVE)) {
    return <AccessDenied />;
  }
  const seesCost = hasPermission(me, PERMISSIONS.COST_VIEW);
  const canPay = hasPermission(me, PERMISSIONS.SUPPLIER_PAY);
  let order = null;
  if (params.order) {
    if (!UUID.test(params.order)) {
      notFound();
    }
    const { data } = await api.GET('/api/v1/purchase-orders/{id}', {
      params: { path: { id: params.order } },
    });
    if (!data) {
      notFound();
    }
    if (!data.can.receive) {
      redirect(`/purchases/orders/${data.id}`);
    }
    order = data;
  } else if (!seesCost) {
    // Without prices, goods are received against an order only.
    return <AccessDenied />;
  }
  const [suppliers, places] = await Promise.all([
    order ? Promise.resolve([]) : loadSupplierChoices(api),
    loadStockLocations(api),
  ]);
  return (
    <>
      <PageHeader title={t('receiveGoods')} subtitle={t('receiveSubtitle')} />
      <ReceiveForm
        order={order}
        suppliers={suppliers}
        locations={locationsWhere(me, PERMISSIONS.PURCHASE_RECEIVE, places)}
        seesCost={seesCost}
        canPay={canPay}
      />
    </>
  );
}
