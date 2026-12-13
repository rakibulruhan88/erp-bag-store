import { hasPermission, PERMISSIONS } from '@bag-erp/shared';
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { PageHeader } from '@/components/ui/page-header';
import { loadStockLocations, locationsWhere } from '@/features/inventory/stock-locations';
import { loadSupplierChoices } from '@/features/purchasing/load';
import { ReturnForm } from '@/features/purchasing/return-form';
import { serverApi } from '@/lib/api';
import { requireUser } from '@/lib/session';

const UUID = /^[0-9a-f-]{36}$/i;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('purchasing');
  return { title: t('newReturn') };
}

/** `?receipt=<id>` returns goods that came on that receipt. */
export default async function NewReturnPage({
  searchParams,
}: {
  searchParams: Promise<{ receipt?: string }>;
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
  let receipt = null;
  if (params.receipt) {
    if (!UUID.test(params.receipt)) {
      notFound();
    }
    const { data } = await api.GET('/api/v1/goods-receipts/{id}', {
      params: { path: { id: params.receipt } },
    });
    if (!data) {
      notFound();
    }
    if (!data.can.return) {
      redirect(`/purchases/receipts/${data.id}`);
    }
    receipt = data;
  }
  const [suppliers, places] = await Promise.all([
    receipt ? Promise.resolve([]) : loadSupplierChoices(api),
    loadStockLocations(api),
  ]);
  return (
    <>
      <PageHeader title={t('newReturn')} subtitle={t('newReturnSubtitle')} />
      <ReturnForm
        receipt={receipt}
        suppliers={suppliers}
        locations={locationsWhere(me, PERMISSIONS.PURCHASE_RECEIVE, places)}
      />
    </>
  );
}
