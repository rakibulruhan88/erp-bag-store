import { hasGlobalPermission, hasPermission, PERMISSIONS, PRODUCT_STATUSES } from '@bag-erp/shared';
import { Package, Plus, Search } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { Button } from '@/components/ui/button';
import { ButtonLink } from '@/components/ui/button-link';
import { Card, CardNotice } from '@/components/ui/card';
import { FilterForm } from '@/components/ui/filter-form';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { Pagination } from '@/components/ui/pagination';
import { Select } from '@/components/ui/select';
import { StatusBadge } from '@/components/ui/status-badge';
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table';
import { CategoryOptions } from '@/features/catalog/options';
import { ProductImportButton } from '@/features/catalog/product-import-dialog';
import { ListThumb } from '@/features/catalog/product-thumb';
import { ProductUpdateButton } from '@/features/sheets/product-update-dialog';
import { serverApi } from '@/lib/api';
import { formatMoney, formatNumber } from '@/lib/format';
import { requireUser } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('products');
  return { title: t('title') };
}

type Status = (typeof PRODUCT_STATUSES)[number];
const UUID = /^[0-9a-f-]{36}$/i;

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<{
    page?: string;
    search?: string;
    status?: string;
    categoryId?: string;
    cost?: string;
  }>;
}) {
  const [t, locale, me, params] = await Promise.all([
    getTranslations(),
    getLocale(),
    requireUser(),
    searchParams,
  ]);
  if (!hasPermission(me, PERMISSIONS.CATALOG_VIEW)) {
    return <AccessDenied />;
  }

  const search = params.search?.trim() || undefined;
  const status: Status = PRODUCT_STATUSES.find((value) => value === params.status) ?? 'active';
  const categoryId =
    params.categoryId && UUID.test(params.categoryId) ? params.categoryId : undefined;
  const page = Math.max(1, Number.parseInt(params.page ?? '1', 10) || 1);
  const canSeeCost = hasPermission(me, PERMISSIONS.COST_VIEW);
  // Which products lack a cost is itself cost information.
  const cost = canSeeCost && params.cost === 'missing' ? ('missing' as const) : undefined;

  const api = await serverApi();
  const [list, categories] = await Promise.all([
    api.GET('/api/v1/catalog/products', {
      params: { query: { page, search, status, categoryId, cost } },
    }),
    api.GET('/api/v1/catalog/categories'),
  ]);
  const products = list.data?.items ?? [];

  return (
    <>
      <PageHeader
        title={t('products.title')}
        subtitle={t('products.subtitle')}
        actions={
          hasGlobalPermission(me, PERMISSIONS.CATALOG_MANAGE) ? (
            <>
              <ProductUpdateButton canPrice={hasGlobalPermission(me, PERMISSIONS.PRICE_UPDATE)} />
              <ProductImportButton />
              <ButtonLink href="/products/new" variant="primary">
                <Plus aria-hidden />
                {t('products.new')}
              </ButtonLink>
            </>
          ) : null
        }
      />

      <Card className="overflow-hidden">
        <FilterForm action="/products" className="p-3">
          <div className="relative min-w-52 flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              type="search"
              name="search"
              defaultValue={search}
              placeholder={t('products.searchPlaceholder')}
              aria-label={t('common.search')}
              className="pl-8"
            />
          </div>
          <Select
            name="categoryId"
            defaultValue={categoryId ?? ''}
            aria-label={t('products.category')}
            className="w-52"
          >
            <option value="">{t('products.allCategories')}</option>
            <CategoryOptions categories={categories.data?.categories ?? []} keep={categoryId} />
          </Select>
          <Select
            name="status"
            defaultValue={status}
            aria-label={t('products.status')}
            className="w-28"
          >
            <option value="active">{t('products.statusActive')}</option>
            <option value="inactive">{t('products.statusInactive')}</option>
            <option value="all">{t('products.statusAll')}</option>
          </Select>
          {canSeeCost ? (
            <Select
              name="cost"
              defaultValue={cost ?? ''}
              aria-label={t('products.costFilter')}
              className="w-40"
            >
              <option value="">{t('products.costAny')}</option>
              <option value="missing">{t('products.costMissing')}</option>
            </Select>
          ) : null}
          <Button type="submit">{t('common.filter')}</Button>
        </FilterForm>

        {products.length > 0 ? (
          <Table>
            <TableHead>
              <Th>{t('products.name')}</Th>
              <Th>{t('products.category')}</Th>
              <Th>{t('products.brand')}</Th>
              <Th className="text-right">{t('products.variants')}</Th>
              <Th className="text-right">{t('products.price')}</Th>
            </TableHead>
            <tbody>
              {products.map((product) => (
                <Tr
                  key={product.id}
                  className="transition-colors duration-150 hover:bg-surface-muted"
                >
                  <Td>
                    <span className="flex items-center gap-3">
                      <ListThumb media={product.cover} />
                      <span className="min-w-0">
                        <span className="flex flex-wrap items-center gap-2">
                          <Link
                            href={`/products/${product.id}`}
                            className="font-medium hover:underline"
                          >
                            {product.name}
                          </Link>
                          {product.isActive ? null : (
                            <StatusBadge tone="neutral">{t('common.inactive')}</StatusBadge>
                          )}
                        </span>
                        <span
                          lang="en"
                          className="block tabular-nums text-xs text-muted-foreground"
                        >
                          {product.code}
                        </span>
                      </span>
                    </span>
                  </Td>
                  <Td className="text-muted-foreground">
                    {product.category.parentName ? `${product.category.parentName} › ` : null}
                    {product.category.name}
                  </Td>
                  <Td className="text-muted-foreground">{product.brand?.name ?? '—'}</Td>
                  <Td className="text-right tabular-nums">
                    {formatNumber(product.variantCount, locale)}
                  </Td>
                  <Td className="text-right whitespace-nowrap tabular-nums">
                    {product.minPrice === null || product.maxPrice === null
                      ? '—'
                      : product.minPrice === product.maxPrice
                        ? formatMoney(product.minPrice, locale)
                        : `${formatMoney(product.minPrice, locale)} – ${formatMoney(product.maxPrice, locale)}`}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <div className="border-t border-border">
            <CardNotice flat icon={<Package aria-hidden />} title={t('products.emptyTitle')}>
              {t('products.emptyBody')}
            </CardNotice>
          </div>
        )}

        {list.data ? (
          <Pagination
            meta={list.data.meta}
            path="/products"
            params={{
              search,
              categoryId,
              status: status === 'active' ? undefined : status,
              cost,
            }}
          />
        ) : null}
      </Card>
    </>
  );
}
