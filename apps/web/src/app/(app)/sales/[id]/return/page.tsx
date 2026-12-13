import { hasPermission, locationsWithPermission, PERMISSIONS, type Sale } from '@bag-erp/shared';
import { ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { ButtonLink } from '@/components/ui/button-link';
import { Card } from '@/components/ui/card';
import { ReturnForm } from '@/features/sales/return-form';
import { serverApi } from '@/lib/api';
import { requireUser } from '@/lib/session';

const UUID = /^[0-9a-f-]{36}$/i;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('salesList');
  return { title: t('returnItems') };
}

export default async function ReturnPage({ params }: { params: Promise<{ id: string }> }) {
  const [t, me, { id }] = await Promise.all([getTranslations(), requireUser(), params]);
  if (!hasPermission(me, PERMISSIONS.SALE_RETURN)) {
    return <AccessDenied />;
  }
  if (!UUID.test(id)) {
    notFound();
  }
  const api = await serverApi();
  const [{ data: row }, { data: places }] = await Promise.all([
    api.GET('/api/v1/sales/{id}', { params: { path: { id } } }),
    api.GET('/api/v1/locations'),
  ]);
  if (!row) {
    notFound();
  }
  const sale: Sale = row;
  const allowed = locationsWithPermission(me, PERMISSIONS.SALE_RETURN);
  const stores = (places?.locations ?? []).filter(
    (place) => place.type === 'STORE' && (allowed === 'all' || allowed.includes(place.id)),
  );
  const customer =
    sale.customer && hasPermission(me, PERMISSIONS.CUSTOMER_VIEW)
      ? (await api.GET('/api/v1/customers/{id}', { params: { path: { id: sale.customer.id } } }))
          .data
      : undefined;

  return (
    <>
      <div className="mb-1 flex items-center gap-3">
        <ButtonLink
          href={`/sales/${sale.id}`}
          variant="ghost"
          size="icon"
          className="-ml-1.5"
          aria-label={t('returns.backToSale')}
        >
          <ArrowLeft aria-hidden />
        </ButtonLink>
        <h1 className="text-xl font-semibold tracking-tight">
          {t('returns.title', { number: sale.number })}
        </h1>
      </div>
      <p className="mb-4 text-muted-foreground">{t('returns.subtitle')}</p>
      {stores.length === 0 ? (
        <Card className="p-6 text-center text-muted-foreground">{t('returns.noStore')}</Card>
      ) : (
        <ReturnForm
          sale={sale}
          stores={stores.map(({ id: storeId, code, name }) => ({ id: storeId, code, name }))}
          lateAlone={locationsWithPermission(me, PERMISSIONS.SALE_RETURN_LATE)}
          balance={customer?.balance ?? null}
        />
      )}
    </>
  );
}
