import { hasPermission, PERMISSIONS } from '@bag-erp/shared';
import { PackageSearch } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { FilterForm } from '@/components/ui/filter-form';
import { Button } from '@/components/ui/button';
import { Card, CardNotice } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { Select } from '@/components/ui/select';
import { loadStockLocations, locationsWhere } from '@/features/inventory/stock-locations';
import { loadSupplierChoices } from '@/features/purchasing/load';
import { RestockTable } from '@/features/purchasing/restock-table';
import { serverApi } from '@/lib/api';
import { requireUser } from '@/lib/session';

const UUID = /^[0-9a-f-]{36}$/i;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('restock');
  return { title: t('title') };
}

export default async function RestockPage({
  searchParams,
}: {
  searchParams: Promise<{ locationId?: string; supplierId?: string }>;
}) {
  const [t, me, params] = await Promise.all([getTranslations(), requireUser(), searchParams]);
  if (!hasPermission(me, PERMISSIONS.PURCHASE_VIEW) || !hasPermission(me, PERMISSIONS.STOCK_VIEW)) {
    return <AccessDenied />;
  }
  const api = await serverApi();
  const [places, suppliers] = await Promise.all([
    loadStockLocations(api),
    loadSupplierChoices(api),
  ]);
  const locations = locationsWhere(me, PERMISSIONS.PURCHASE_VIEW, places);
  const locationId =
    locations.find((place) => place.id === params.locationId)?.id ?? locations[0]?.id ?? '';
  const supplierId =
    params.supplierId && UUID.test(params.supplierId) ? params.supplierId : undefined;
  const { data } = locationId
    ? await api.GET('/api/v1/restock', { params: { query: { locationId, supplierId } } })
    : { data: undefined };

  return (
    <>
      <PageHeader title={t('restock.title')} subtitle={t('restock.subtitle')} />
      <FilterForm action="/purchases/restock" className="mb-4">
        <Select
          name="locationId"
          defaultValue={locationId}
          aria-label={t('stock.location')}
          className="w-48"
        >
          {locations.map((place) => (
            <option key={place.id} value={place.id}>
              {place.name}
            </option>
          ))}
        </Select>
        <Select
          name="supplierId"
          defaultValue={supplierId ?? ''}
          aria-label={t('purchasing.supplier')}
          className="w-56"
        >
          <option value="">{t('restock.allSuppliers')}</option>
          {suppliers.map((supplier) => (
            <option key={supplier.id} value={supplier.id}>
              {supplier.name}
            </option>
          ))}
        </Select>
        <Button type="submit">{t('common.filter')}</Button>
      </FilterForm>
      {data && data.rows.length > 0 ? (
        <RestockTable list={data} supplierId={supplierId} />
      ) : (
        <Card>
          <CardNotice flat icon={<PackageSearch aria-hidden />} title={t('restock.emptyTitle')}>
            {t('restock.emptyBody')}
          </CardNotice>
        </Card>
      )}
    </>
  );
}
