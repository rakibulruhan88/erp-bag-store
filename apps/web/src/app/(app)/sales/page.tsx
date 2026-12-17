import {
  hasPermission,
  PERMISSIONS,
  SALE_PAYMENT_METHODS,
  SELLING_LOCATION_TYPES,
  type SalePaymentMethod,
} from '@bag-erp/shared';
import { CalendarDays, ReceiptText, ShoppingBag } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { getFormatter, getLocale, getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { Button } from '@/components/ui/button';
import { ButtonLink } from '@/components/ui/button-link';
import { Card, CardNotice } from '@/components/ui/card';
import { ClearFilter } from '@/components/ui/clear-filter';
import { FilterForm } from '@/components/ui/filter-form';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { Pagination } from '@/components/ui/pagination';
import { Select } from '@/components/ui/select';
import { StatusBadge } from '@/components/ui/status-badge';
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table';
import { serverApi } from '@/lib/api';
import { formatMoney, formatNumber } from '@/lib/format';
import { requireUser } from '@/lib/session';
import { LocationDot } from '@/components/location-dot';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('salesList');
  return { title: t('title') };
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Always in the counter's order, however the payments were typed in. */
const inOrder = (methods: SalePaymentMethod[]) =>
  SALE_PAYMENT_METHODS.filter((method) => methods.includes(method));

const UUID = /^[0-9a-f-]{36}$/i;

export default async function SalesPage({
  searchParams,
}: {
  searchParams: Promise<{
    page?: string;
    locationId?: string;
    from?: string;
    to?: string;
    search?: string;
    customerId?: string;
  }>;
}) {
  const [t, format, locale, me, params] = await Promise.all([
    getTranslations(),
    getFormatter(),
    getLocale(),
    requireUser(),
    searchParams,
  ]);
  if (!hasPermission(me, PERMISSIONS.SALE_VIEW)) {
    return <AccessDenied />;
  }
  const page = Math.max(1, Number.parseInt(params.page ?? '1', 10) || 1);
  const filters = {
    locationId: params.locationId || undefined,
    from: params.from && DATE.test(params.from) ? params.from : undefined,
    to: params.to && DATE.test(params.to) ? params.to : undefined,
    search: params.search?.trim() || undefined,
    customerId: params.customerId && UUID.test(params.customerId) ? params.customerId : undefined,
  };
  const api = await serverApi();
  const [{ data }, { data: places }] = await Promise.all([
    api.GET('/api/v1/sales', { params: { query: { page, ...filters } } }),
    api.GET('/api/v1/locations'),
  ]);
  const rows = data?.items ?? [];
  // Sales are made at the stores and the warehouse.
  const sellers = (places?.locations ?? []).filter((place) =>
    SELLING_LOCATION_TYPES.some((type) => type === place.type),
  );
  const filtered = Object.values(filters).some(Boolean);
  // Every row is this customer's, so the first one names them.
  const customerName = filters.customerId ? rows[0]?.customer?.name : undefined;

  return (
    <>
      <PageHeader
        title={t('salesList.title')}
        subtitle={t('salesList.subtitle')}
        actions={
          <>
            <ButtonLink href="/sales/day">
              <CalendarDays aria-hidden />
              {t('salesList.daySummary')}
            </ButtonLink>
            {hasPermission(me, PERMISSIONS.SALE_CREATE) ? (
              <ButtonLink href="/pos" variant="primary">
                <ShoppingBag aria-hidden />
                {t('salesList.openPos')}
              </ButtonLink>
            ) : null}
          </>
        }
      />
      <Card className="overflow-hidden">
        <FilterForm action="/sales" className="border-b border-border p-3">
          {filters.customerId ? (
            <input type="hidden" name="customerId" value={filters.customerId} />
          ) : null}
          <label className="block space-y-1">
            <span className="block text-xs text-muted-foreground">
              {t('salesList.searchNumber')}
            </span>
            <Input
              name="search"
              defaultValue={filters.search}
              placeholder="INV-"
              className="w-32"
            />
          </label>
          {sellers.length > 1 ? (
            <label className="block space-y-1">
              <span className="block text-xs text-muted-foreground">{t('stock.location')}</span>
              <Select name="locationId" defaultValue={filters.locationId ?? ''} className="w-36">
                <option value="">{t('stock.allLocations')}</option>
                {sellers.map((place) => (
                  <option key={place.id} value={place.id}>
                    {place.name}
                  </option>
                ))}
              </Select>
            </label>
          ) : null}
          <label className="block space-y-1">
            <span className="block text-xs text-muted-foreground">{t('salesList.from')}</span>
            <Input type="date" name="from" defaultValue={filters.from} className="w-36" />
          </label>
          <label className="block space-y-1">
            <span className="block text-xs text-muted-foreground">{t('salesList.to')}</span>
            <Input type="date" name="to" defaultValue={filters.to} className="w-36" />
          </label>
          <Button type="submit">{t('common.filter')}</Button>
          {filtered ? <ClearFilter href="/sales" /> : null}
        </FilterForm>
        {filters.customerId ? (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border bg-info-subtle px-4 py-2 text-info">
            <span>
              {customerName
                ? t('salesList.onlyCustomer', { name: customerName })
                : t('salesList.onlyOneCustomer')}
            </span>
            <Link href="/sales" className="font-medium underline underline-offset-2">
              {t('salesList.showAll')}
            </Link>
          </p>
        ) : null}
        {rows.length === 0 ? (
          <CardNotice
            flat
            icon={<ReceiptText aria-hidden />}
            title={filtered ? t('salesList.noMatchTitle') : t('salesList.emptyTitle')}
            action={
              filtered ? (
                <ButtonLink href="/sales">{t('common.clearFilter')}</ButtonLink>
              ) : hasPermission(me, PERMISSIONS.SALE_CREATE) ? (
                <ButtonLink href="/pos" variant="primary">
                  <ShoppingBag aria-hidden />
                  {t('salesList.openPos')}
                </ButtonLink>
              ) : null
            }
          >
            {filtered ? t('salesList.noMatchBody') : t('salesList.emptyBody')}
          </CardNotice>
        ) : (
          <Table stack={false}>
            <TableHead>
              <Th>{t('salesList.sale')}</Th>
              <Th className="max-md:hidden">{t('stock.location')}</Th>
              <Th className="max-md:hidden">{t('salesList.items')}</Th>
              <Th className="max-md:hidden">{t('salesList.paidBy')}</Th>
              <Th className="text-right">{t('salesList.total')}</Th>
            </TableHead>
            <tbody>
              {rows.map((row) => (
                <Tr key={row.id} className="transition-colors duration-150 hover:bg-surface-muted">
                  <Td className="whitespace-nowrap">
                    <span className="flex items-center gap-2">
                      <Link
                        href={`/sales/${row.id}`}
                        lang="en"
                        className="font-medium tabular-nums hover:underline"
                      >
                        {row.number}
                      </Link>
                      {row.status === 'VOIDED' ? (
                        <StatusBadge tone="neutral">
                          {t('purchasing.documentStatuses.VOIDED')}
                        </StatusBadge>
                      ) : null}
                    </span>
                    <span className="block text-xs text-muted-foreground tabular-nums">
                      {format.dateTime(new Date(row.createdAt), {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </span>
                    {/* On a phone the other columns fold in here, so the total stays in sight. */}
                    <span className="mt-1 flex items-center gap-1.5 text-xs md:hidden">
                      <LocationDot locationId={row.location.id} />
                      {row.location.name}
                    </span>
                    <span className="block text-xs text-muted-foreground md:hidden">
                      {inOrder(row.methods)
                        .map((method) => t(`pos.methods.${method}`))
                        .join(', ')}
                    </span>
                    {row.customer ? (
                      <span className="block max-w-48 truncate text-xs md:hidden">
                        {row.customer.name}
                      </span>
                    ) : null}
                  </Td>
                  <Td className="whitespace-nowrap max-md:hidden">
                    <span className="flex items-center gap-1.5">
                      <LocationDot locationId={row.location.id} />
                      {row.location.name}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {row.cashier?.fullName ?? '—'}
                    </span>
                  </Td>
                  <Td className="max-w-56 truncate max-md:hidden">
                    {row.firstItem}
                    {row.lineCount > 1 ? (
                      <span className="text-muted-foreground">
                        {' '}
                        +{formatNumber(row.lineCount - 1, locale)}
                      </span>
                    ) : null}
                  </Td>
                  <Td className="text-muted-foreground max-md:hidden">
                    {inOrder(row.methods)
                      .map((method) => t(`pos.methods.${method}`))
                      .join(', ')}
                    {row.customer ? (
                      <Link
                        href={`/customers/${row.customer.id}`}
                        className="block text-xs text-link hover:underline"
                      >
                        {row.customer.name}
                      </Link>
                    ) : null}
                  </Td>
                  <Td className="text-right font-medium whitespace-nowrap tabular-nums">
                    {formatMoney(row.total, locale)}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
        {data ? <Pagination meta={data.meta} path="/sales" params={filters} /> : null}
      </Card>
    </>
  );
}
