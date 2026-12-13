'use client';

import type { MediaLibraryItem } from '@bag-erp/shared';
import { useRouter } from 'next/navigation';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { ConfirmButton } from '@/components/ui/confirm-button';
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table';
import { ListThumb } from '@/features/catalog/product-thumb';
import { mediaTypeLabel } from '@/features/media/media-thumb';
import { browserApi } from '@/lib/browser-api';
import { formatFileSize, formatNumber } from '@/lib/format';

const inUse = (file: MediaLibraryItem) => file.productCount + file.categoryCount > 0;

/**
 * The files of one page of the library. Unused files can be ticked and
 * deleted together; a file a product or category shows cannot be ticked.
 */
export function FileTable({ files }: { files: MediaLibraryItem[] }) {
  const t = useTranslations();
  const locale = useLocale();
  const format = useFormatter();
  const router = useRouter();
  const [chosen, setChosen] = useState<Set<string>>(new Set());

  const deletable = files.filter((file) => !inUse(file));
  const picked = deletable.filter((file) => chosen.has(file.id));
  const allPicked = deletable.length > 0 && picked.length === deletable.length;

  const toggle = (id: string, on: boolean) =>
    setChosen((current) => {
      const next = new Set(current);
      if (on) {
        next.add(id);
      } else {
        next.delete(id);
      }
      return next;
    });

  async function remove(): Promise<string | void> {
    let failed = 0;
    for (const file of picked) {
      try {
        const { response } = await browserApi.DELETE('/api/v1/media/{id}', {
          params: { path: { id: file.id } },
        });
        if (!response.ok) {
          failed += 1;
        }
      } catch {
        failed += 1;
      }
    }
    setChosen(new Set());
    router.refresh();
    if (failed > 0) {
      return t('files.deleteFailed', { count: formatNumber(failed, locale) });
    }
  }

  return (
    <>
      {picked.length > 0 ? (
        <div className="flex animate-fade-in items-center justify-between gap-3 border-t border-border bg-surface-muted px-4 py-2">
          <span className="font-medium">
            {t('media.selectedCount', { count: formatNumber(picked.length, locale) })}
          </span>
          <ConfirmButton
            danger
            label={t('files.deleteSelected', { count: formatNumber(picked.length, locale) })}
            title={t('files.deleteTitle', { count: formatNumber(picked.length, locale) })}
            description={t('files.deleteBody')}
            onConfirm={remove}
          />
        </div>
      ) : null}

      <Table>
        <TableHead>
          <Th className="w-0 pr-0">
            <input
              type="checkbox"
              className="size-4 align-middle accent-(--accent) disabled:opacity-50"
              checked={allPicked}
              disabled={deletable.length === 0}
              aria-label={t('files.selectAll')}
              onChange={(event) =>
                setChosen(
                  event.target.checked ? new Set(deletable.map((file) => file.id)) : new Set(),
                )
              }
            />
          </Th>
          <Th>{t('files.file')}</Th>
          <Th className="text-right">{t('files.size')}</Th>
          <Th>{t('files.added')}</Th>
          <Th>{t('files.usedIn')}</Th>
        </TableHead>
        <tbody>
          {files.map((file) => {
            const used = inUse(file);
            return (
              <Tr key={file.id} className="transition-colors duration-150 hover:bg-surface-muted">
                <Td className="w-0 pr-0 align-middle">
                  <input
                    type="checkbox"
                    className="size-4 align-middle accent-(--accent) disabled:opacity-50"
                    checked={chosen.has(file.id)}
                    disabled={used}
                    title={used ? t('files.inUse') : undefined}
                    aria-label={t('files.select', { name: file.name })}
                    onChange={(event) => toggle(file.id, event.target.checked)}
                  />
                </Td>
                <Td className="align-middle">
                  <span className="flex items-center gap-3">
                    <ListThumb media={file} />
                    <span className="min-w-0">
                      <span className="block max-w-md truncate" title={file.name}>
                        {file.name}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {mediaTypeLabel(file)}
                        {file.width && file.height
                          ? ` · ${formatNumber(file.width, locale)} × ${formatNumber(file.height, locale)}`
                          : null}
                      </span>
                    </span>
                  </span>
                </Td>
                <Td className="text-right align-middle whitespace-nowrap tabular-nums">
                  {formatFileSize(file.sizeBytes, locale)}
                </Td>
                <Td className="align-middle whitespace-nowrap text-muted-foreground">
                  {format.dateTime(new Date(file.createdAt), { dateStyle: 'medium' })}
                </Td>
                <Td className="align-middle text-muted-foreground">
                  {used
                    ? [
                        file.productCount > 0
                          ? t('files.usedProducts', {
                              count: formatNumber(file.productCount, locale),
                            })
                          : null,
                        file.categoryCount > 0
                          ? t('files.usedCategories', {
                              count: formatNumber(file.categoryCount, locale),
                            })
                          : null,
                      ]
                        .filter(Boolean)
                        .join(', ')
                    : t('files.unused')}
                </Td>
              </Tr>
            );
          })}
        </tbody>
      </Table>
    </>
  );
}
