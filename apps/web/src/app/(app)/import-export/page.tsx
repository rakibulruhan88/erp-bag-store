import { hasGlobalPermission, PERMISSIONS } from '@bag-erp/shared';
import { Download, FileSpreadsheet } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { getFormatter, getLocale, getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { buttonVariants } from '@/components/ui/button';
import { Button } from '@/components/ui/button';
import { Card, CardNotice } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { Pagination } from '@/components/ui/pagination';
import { Select } from '@/components/ui/select';
import { StatusBadge } from '@/components/ui/status-badge';
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table';
import { ProductImportButton } from '@/features/catalog/product-import-dialog';
import { loadStockLocations, locationsWhere } from '@/features/inventory/stock-locations';
import { BalanceSheetButton } from '@/features/sheets/balance-sheet-dialog';
import { ProductUpdateButton } from '@/features/sheets/product-update-dialog';
import { serverApi } from '@/lib/api';
import { formatNumber } from '@/lib/format';
import { requireUser } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('transfers');
  return { title: t('dataTitle') };
}

/** Like Shopify's import and export: every spreadsheet in one place, with its history. */
export default async function ImportExportPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const [t, format, locale, me, params] = await Promise.all([
    getTranslations(),
    getFormatter(),
    getLocale(),
    requireUser(),
    searchParams,
  ]);
  if (!hasGlobalPermission(me, PERMISSIONS.CATALOG_MANAGE)) {
    return <AccessDenied />;
  }
  const page = Math.max(1, Number.parseInt(params.page ?? '1', 10) || 1);
  const api = await serverApi();
  const [{ data }, stockPlaces] = await Promise.all([
    api.GET('/api/v1/transfers', { params: { query: { page } } }),
    loadStockLocations(api),
  ]);
  const countPlaces = locationsWhere(me, PERMISSIONS.STOCK_ADJUST, stockPlaces);
  const rows = data?.items ?? [];
  const download = buttonVariants({ variant: 'secondary' });

  return (
    <>
      <PageHeader title={t('transfers.dataTitle')} subtitle={t('transfers.dataSubtitle')} />

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card className="divide-y divide-border">
          <h2 className="p-4 text-sm font-semibold">{t('transfers.exportTitle')}</h2>
          <Line title={t('transfers.catalogue')} hint={t('transfers.catalogueHint')}>
            <a href="/api/v1/catalog/export/catalogue" download className={download}>
              <Download aria-hidden />
              {t('transfers.download')}
            </a>
          </Line>
          <Line title={t('transfers.priceList')} hint={t('transfers.priceListHint')}>
            <a href="/api/v1/catalog/export/price-list" download className={download}>
              <Download aria-hidden />
              {t('transfers.download')}
            </a>
          </Line>
          {countPlaces.length > 0 ? (
            <Line title={t('transfers.countSheet')} hint={t('transfers.countSheetHint')}>
              <form action="/api/v1/inventory/sheets/count" method="get" className="flex gap-2">
                <Select
                  name="locationId"
                  aria-label={t('stock.location')}
                  className="w-36"
                  defaultValue={countPlaces[0]?.id}
                >
                  {countPlaces.map((place) => (
                    <option key={place.id} value={place.id}>
                      {place.name}
                    </option>
                  ))}
                </Select>
                <Button type="submit">
                  <Download aria-hidden />
                  {t('transfers.download')}
                </Button>
              </form>
            </Line>
          ) : null}
        </Card>

        <Card className="divide-y divide-border">
          <h2 className="p-4 text-sm font-semibold">{t('transfers.importTitle')}</h2>
          <Line title={t('transfers.newProducts')} hint={t('transfers.newProductsHint')}>
            <ProductImportButton />
          </Line>
          <Line title={t('transfers.updateProducts')} hint={t('transfers.updateProductsHint')}>
            <ProductUpdateButton canPrice={hasGlobalPermission(me, PERMISSIONS.PRICE_UPDATE)} />
          </Line>
          <Line title={t('transfers.openingStock')} hint={t('transfers.openingStockHint')}>
            <Link href="/inventory/opening" className={download}>
              {t('transfers.open')}
            </Link>
          </Line>
          <Line title={t('transfers.countedSheet')} hint={t('transfers.countedSheetHint')}>
            <Link href="/inventory/counts" className={download}>
              {t('transfers.open')}
            </Link>
          </Line>
          {hasGlobalPermission(me, PERMISSIONS.CUSTOMER_MANAGE) ? (
            <Line
              title={t('transfers.customerBalances')}
              hint={t('transfers.customerBalancesHint')}
            >
              <BalanceSheetButton party="customers" />
            </Line>
          ) : null}
          {hasGlobalPermission(me, PERMISSIONS.PURCHASE_ORDER) ? (
            <Line
              title={t('transfers.supplierBalances')}
              hint={t('transfers.supplierBalancesHint')}
            >
              <BalanceSheetButton party="suppliers" />
            </Line>
          ) : null}
        </Card>
      </div>

      <Card className="mt-4 overflow-hidden">
        <h2 className="p-4 pb-3 text-sm font-semibold">{t('transfers.historyTitle')}</h2>
        {rows.length === 0 ? (
          <div className="border-t border-border">
            <CardNotice
              flat
              icon={<FileSpreadsheet aria-hidden />}
              title={t('transfers.historyEmptyTitle')}
            >
              {t('transfers.historyEmptyBody')}
            </CardNotice>
          </div>
        ) : (
          <Table>
            <TableHead>
              <Th>{t('transfers.when')}</Th>
              <Th>{t('transfers.what')}</Th>
              <Th>{t('transfers.file')}</Th>
              <Th className="text-right">{t('transfers.rows')}</Th>
              <Th>{t('transfers.who')}</Th>
            </TableHead>
            <tbody>
              {rows.map((row) => (
                <Tr key={row.id}>
                  <Td className="whitespace-nowrap text-muted-foreground tabular-nums">
                    {format.dateTime(new Date(row.createdAt), {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </Td>
                  <Td>
                    <span className="flex items-center gap-2">
                      <StatusBadge tone={row.direction === 'IMPORT' ? 'info' : 'neutral'}>
                        {t(`transfers.directions.${row.direction}`)}
                      </StatusBadge>
                      {t(`transfers.kinds.${row.kind}`)}
                    </span>
                    {row.location ? (
                      <span className="block text-xs text-muted-foreground">
                        {row.location.name}
                      </span>
                    ) : null}
                  </Td>
                  <Td className="max-w-56 truncate" title={row.fileName}>
                    {row.fileName}
                  </Td>
                  <Td className="text-right tabular-nums">{formatNumber(row.rows, locale)}</Td>
                  <Td>{row.user?.fullName ?? '—'}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
        {data ? <Pagination meta={data.meta} path="/import-export" params={{}} /> : null}
      </Card>
    </>
  );
}

function Line({
  title,
  hint,
  children,
}: {
  title: string;
  hint: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 p-4">
      <div className="min-w-0 flex-1 basis-56">
        <p className="font-medium">{title}</p>
        <p className="text-muted-foreground">{hint}</p>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}
