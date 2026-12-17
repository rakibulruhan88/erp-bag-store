import { hasGlobalPermission, hasPermission, PERMISSIONS } from '@bag-erp/shared';
import { Search, Truck } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { getFormatter, getLocale, getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { Button } from '@/components/ui/button';
import { Card, CardNotice } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { FilterForm } from '@/components/ui/filter-form';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { Pagination } from '@/components/ui/pagination';
import { StatusBadge } from '@/components/ui/status-badge';
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table';
import { SupplierFormButton } from '@/features/purchasing/supplier-form-dialog';
import { serverApi } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatMoney } from '@/lib/format';
import { requireUser } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('purchasing');
  return { title: t('suppliersTitle') };
}

export default async function SuppliersPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; search?: string; overdue?: string }>;
}) {
  const [t, format, locale, me, params] = await Promise.all([
    getTranslations(),
    getFormatter(),
    getLocale(),
    requireUser(),
    searchParams,
  ]);
  if (!hasPermission(me, PERMISSIONS.PURCHASE_VIEW)) {
    return <AccessDenied />;
  }
  const search = params.search?.trim() || undefined;
  const overdue = params.overdue === 'true' ? true : undefined;
  const page = Math.max(1, Number.parseInt(params.page ?? '1', 10) || 1);
  const api = await serverApi();
  const { data } = await api.GET('/api/v1/suppliers', {
    params: { query: { page, search, overdue, status: 'all' } },
  });
  const rows = data?.items ?? [];
  const showsMoney = rows.some((row) => row.balance !== undefined);

  return (
    <>
      <PageHeader
        title={t('purchasing.suppliersTitle')}
        subtitle={t('purchasing.suppliersSubtitle')}
        actions={
          hasGlobalPermission(me, PERMISSIONS.PURCHASE_ORDER) ? <SupplierFormButton /> : null
        }
      />
      <Card className="overflow-hidden">
        <FilterForm action="/purchases/suppliers" className="p-3">
          <div className="relative min-w-52 flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              type="search"
              name="search"
              defaultValue={search}
              placeholder={t('purchasing.searchSuppliers')}
              aria-label={t('common.search')}
              className="pl-8"
            />
          </div>
          {showsMoney || overdue ? (
            <Checkbox
              name="overdue"
              value="true"
              label={t('purchasing.onlyOverdue')}
              defaultChecked={overdue}
            />
          ) : null}
          <Button type="submit">{t('common.filter')}</Button>
        </FilterForm>
        {rows.length === 0 ? (
          <div className="border-t border-border">
            <CardNotice flat icon={<Truck aria-hidden />} title={t('purchasing.noSuppliers')}>
              {t('purchasing.noSuppliersBody')}
            </CardNotice>
          </div>
        ) : (
          <Table>
            <TableHead>
              <Th>{t('purchasing.supplier')}</Th>
              <Th>{t('purchasing.phone')}</Th>
              {showsMoney ? <Th className="text-right">{t('purchasing.owed')}</Th> : null}
              {showsMoney ? <Th className="text-right">{t('purchasing.overdue')}</Th> : null}
              <Th>{t('purchasing.lastBill')}</Th>
            </TableHead>
            <tbody>
              {rows.map((row) => (
                <Tr key={row.id} className="transition-colors duration-150 hover:bg-surface-muted">
                  <Td>
                    <Link
                      href={`/purchases/suppliers/${row.id}`}
                      className="font-medium hover:underline"
                    >
                      {row.name}
                    </Link>
                    <span className="flex items-center gap-2 text-xs text-muted-foreground">
                      <span lang="en" className="whitespace-nowrap tabular-nums">
                        {row.code}
                      </span>
                      {row.isActive ? null : (
                        <StatusBadge tone="neutral">{t('common.inactive')}</StatusBadge>
                      )}
                    </span>
                  </Td>
                  <Td className="tabular-nums">{row.phone ?? '—'}</Td>
                  {showsMoney ? (
                    <Td className="text-right tabular-nums">
                      {row.balance ? formatMoney(row.balance, locale) : '—'}
                    </Td>
                  ) : null}
                  {showsMoney ? (
                    <Td
                      className={cn(
                        'text-right tabular-nums',
                        row.overdue && row.overdue !== '0.00' && 'font-medium text-danger',
                      )}
                    >
                      {row.overdue && row.overdue !== '0.00'
                        ? formatMoney(row.overdue, locale)
                        : '—'}
                    </Td>
                  ) : null}
                  <Td className="text-muted-foreground tabular-nums">
                    {row.lastBillAt
                      ? format.dateTime(new Date(row.lastBillAt), { dateStyle: 'medium' })
                      : '—'}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
        {data ? (
          <Pagination
            meta={data.meta}
            path="/purchases/suppliers"
            params={{ search, overdue: overdue ? 'true' : undefined }}
          />
        ) : null}
      </Card>
    </>
  );
}
