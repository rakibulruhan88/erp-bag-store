import { hasGlobalPermission, MEDIA_KINDS, PERMISSIONS, type MediaKind } from '@bag-erp/shared';
import { ImageIcon, Search } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { Button } from '@/components/ui/button';
import { Card, CardNotice } from '@/components/ui/card';
import { FilterForm } from '@/components/ui/filter-form';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { Pagination } from '@/components/ui/pagination';
import { Select } from '@/components/ui/select';
import { FileTable } from '@/features/files/file-table';
import { FileUploadArea } from '@/features/files/file-upload-area';
import { serverApi } from '@/lib/api';
import { requireUser } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('files');
  return { title: t('title') };
}

export default async function FilesPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; search?: string; kind?: string }>;
}) {
  const [t, me, params] = await Promise.all([getTranslations(), requireUser(), searchParams]);
  if (!hasGlobalPermission(me, PERMISSIONS.CATALOG_MANAGE)) {
    return <AccessDenied />;
  }

  const search = params.search?.trim() || undefined;
  const kind: MediaKind | undefined = MEDIA_KINDS.find((value) => value === params.kind);
  const page = Math.max(1, Number.parseInt(params.page ?? '1', 10) || 1);

  const api = await serverApi();
  const { data } = await api.GET('/api/v1/media', {
    params: { query: { page, pageSize: 50, search, kind } },
  });
  const files = data?.items ?? [];

  return (
    <>
      <PageHeader title={t('files.title')} subtitle={t('files.subtitle')} />

      <FileUploadArea>
        <Card className="overflow-hidden">
          <FilterForm action="/files" className="p-3">
            <div className="relative min-w-52 flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                type="search"
                name="search"
                defaultValue={search}
                placeholder={t('files.searchPlaceholder')}
                aria-label={t('common.search')}
                className="pl-8"
              />
            </div>
            <Select
              name="kind"
              defaultValue={kind ?? ''}
              aria-label={t('media.kind')}
              className="w-36"
            >
              <option value="">{t('media.kindAll')}</option>
              <option value="IMAGE">{t('media.kindImage')}</option>
              <option value="VIDEO">{t('media.kindVideo')}</option>
            </Select>
            <Button type="submit">{t('common.filter')}</Button>
          </FilterForm>

          {files.length > 0 ? (
            // A fresh table, and selection, for each page of results.
            <FileTable key={`${page}:${search ?? ''}:${kind ?? ''}`} files={files} />
          ) : (
            <div className="border-t border-border">
              <CardNotice flat icon={<ImageIcon aria-hidden />} title={t('files.emptyTitle')}>
                {t('files.emptyBody')}
              </CardNotice>
            </div>
          )}

          {data ? <Pagination meta={data.meta} path="/files" params={{ search, kind }} /> : null}
        </Card>
      </FileUploadArea>
    </>
  );
}
