import { hasGlobalPermission, hasPermission, PERMISSIONS, type Category } from '@bag-erp/shared';
import { FolderTree, Plus, Search } from 'lucide-react';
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
import { StatusBadge } from '@/components/ui/status-badge';
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table';
import { ListThumb } from '@/features/catalog/product-thumb';
import { serverApi } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatNumber } from '@/lib/format';
import { requireUser } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('categories');
  return { title: t('title') };
}

export default async function CategoriesPage({
  searchParams,
}: {
  searchParams: Promise<{ search?: string }>;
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

  const api = await serverApi();
  const all = (await api.GET('/api/v1/catalog/categories')).data?.categories ?? [];
  const byId = new Map(all.map((category) => [category.id, category]));
  const search = params.search?.trim().toLowerCase() || undefined;

  // As a tree: each top-level category, then what sits under it. A search
  // shows the matches on their own, each with where it belongs.
  const rows: Array<{ category: Category; parent: Category | undefined; indent: boolean }> = search
    ? all
        .filter((category) => category.name.toLowerCase().includes(search))
        .map((category) => ({
          category,
          parent: category.parentId ? byId.get(category.parentId) : undefined,
          indent: false,
        }))
    : all
        .filter((category) => !category.parentId)
        .flatMap((parent) => [
          { category: parent, parent: undefined, indent: false },
          ...all
            .filter((category) => category.parentId === parent.id)
            .map((category) => ({ category, parent: undefined, indent: true })),
        ]);

  return (
    <>
      <PageHeader
        title={t('categories.title')}
        subtitle={t('categories.subtitle')}
        actions={
          hasGlobalPermission(me, PERMISSIONS.CATALOG_MANAGE) ? (
            <ButtonLink href="/categories/new" variant="primary">
              <Plus aria-hidden />
              {t('categories.create')}
            </ButtonLink>
          ) : null
        }
      />

      <Card className="overflow-hidden">
        <FilterForm action="/categories" className="p-3">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              type="search"
              name="search"
              defaultValue={params.search}
              placeholder={t('categories.searchPlaceholder')}
              aria-label={t('common.search')}
              className="pl-8"
            />
          </div>
          <Button type="submit">{t('common.filter')}</Button>
        </FilterForm>

        {rows.length > 0 ? (
          <Table>
            <TableHead>
              <Th>{t('categories.name')}</Th>
              <Th className="text-right">{t('categories.products')}</Th>
              <Th>{t('categories.status')}</Th>
            </TableHead>
            <tbody>
              {rows.map(({ category, parent, indent }) => (
                <Tr
                  key={category.id}
                  className="transition-colors duration-150 hover:bg-surface-muted"
                >
                  <Td className={cn('align-middle', indent && 'pl-12')}>
                    <span className="flex items-center gap-3">
                      <ListThumb media={category.image} />
                      <span className="min-w-0">
                        <Link
                          href={`/categories/${category.id}`}
                          className="font-medium hover:underline"
                        >
                          {category.name}
                        </Link>
                        {parent ? (
                          <span className="block text-xs text-muted-foreground">{parent.name}</span>
                        ) : null}
                      </span>
                    </span>
                  </Td>
                  <Td className="text-right align-middle tabular-nums">
                    {formatNumber(category.productCount, locale)}
                  </Td>
                  <Td className="align-middle">
                    <StatusBadge tone={category.isActive ? 'success' : 'neutral'}>
                      {category.isActive ? t('common.active') : t('common.inactive')}
                    </StatusBadge>
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <div className="border-t border-border">
            <CardNotice flat icon={<FolderTree aria-hidden />} title={t('categories.emptyTitle')}>
              {t('categories.emptyBody')}
            </CardNotice>
          </div>
        )}
      </Card>
    </>
  );
}
