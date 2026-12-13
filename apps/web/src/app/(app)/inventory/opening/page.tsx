import { hasPermission, PERMISSIONS } from '@bag-erp/shared';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { PageHeader } from '@/components/ui/page-header';
import { StockDocumentForm } from '@/features/inventory/stock-document-form';
import { loadStockLocations, locationsWhere } from '@/features/inventory/stock-locations';
import { OpeningSheetButton } from '@/features/sheets/opening-sheet-dialog';
import { serverApi } from '@/lib/api';
import { requireUser } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('opening');
  return { title: t('title') };
}

export default async function OpeningStockPage() {
  const [t, me, api] = await Promise.all([getTranslations('opening'), requireUser(), serverApi()]);
  if (!hasPermission(me, PERMISSIONS.STOCK_OPENING)) {
    return <AccessDenied />;
  }
  const locations = locationsWhere(me, PERMISSIONS.STOCK_OPENING, await loadStockLocations(api));
  if (locations.length === 0) {
    return <AccessDenied />;
  }

  return (
    <>
      <PageHeader
        title={t('title')}
        subtitle={t('subtitle')}
        actions={<OpeningSheetButton locations={locations} />}
      />
      <StockDocumentForm mode="opening" locations={locations} />
    </>
  );
}
