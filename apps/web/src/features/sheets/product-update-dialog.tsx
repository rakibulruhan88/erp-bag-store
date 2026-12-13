'use client';

import {
  productUpdatePreviewSchema,
  productUpdateResultSchema,
  type ProductUpdatePreview,
  type ProductUpdateResult,
} from '@bag-erp/shared';
import { Download, RefreshCw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { FormError } from '@/components/ui/form-error';
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table';
import type { ErrorKey } from '@/lib/api-error';
import { formatMoney, formatNumber } from '@/lib/format';
import { sendSheet, UploadError } from '@/lib/upload';
import { SheetDropZone } from './sheet-drop-zone';
import { SheetIssueList } from './sheet-issue-list';

/**
 * Changes prices and barcodes in bulk: export the catalogue, edit it, send it
 * back. The preview lists every change before anything is saved.
 */
export function ProductUpdateButton({ canPrice }: { canPrice: boolean }) {
  const t = useTranslations('productUpdate');
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <RefreshCw aria-hidden />
        {t('button')}
      </Button>
      {open ? <UpdateDialog canPrice={canPrice} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function UpdateDialog({ canPrice, onClose }: { canPrice: boolean; onClose: () => void }) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ProductUpdatePreview | null>(null);
  const [done, setDone] = useState<ProductUpdateResult | null>(null);
  const [failure, setFailure] = useState<ErrorKey | null>(null);
  const [pending, setPending] = useState(false);
  const n = (value: number) => formatNumber(value, locale);
  const shown = (field: string, value: string | null) =>
    value === null ? '—' : field === 'barcode' ? value : formatMoney(value, locale);

  async function run<T>(work: () => Promise<T>): Promise<T | null> {
    setPending(true);
    setFailure(null);
    try {
      return await work();
    } catch (error) {
      setFailure(error instanceof UploadError ? error.key : 'UNEXPECTED');
      return null;
    } finally {
      setPending(false);
    }
  }

  async function check() {
    if (file) {
      const result = await run(() =>
        sendSheet('/api/v1/catalog/import/update/preview', file, (body) =>
          productUpdatePreviewSchema.parse(body),
        ),
      );
      setPreview(result);
    }
  }

  async function apply() {
    if (file) {
      const result = await run(() =>
        sendSheet('/api/v1/catalog/import/update', file, (body) =>
          productUpdateResultSchema.parse(body),
        ),
      );
      if (result) {
        setDone(result);
        router.refresh();
      }
    }
  }

  const blocked = preview !== null && preview.changesPrices && !canPrice;
  const footer = done ? (
    <Button variant="primary" onClick={onClose}>
      {t('common.close')}
    </Button>
  ) : preview ? (
    <>
      <Button onClick={() => setPreview(null)} disabled={pending}>
        {t('productImport.back')}
      </Button>
      <Button
        variant="primary"
        onClick={apply}
        disabled={pending || preview.issueCount > 0 || preview.variants === 0 || blocked}
      >
        {pending
          ? t('productUpdate.applying')
          : t('productUpdate.apply', { count: n(preview.variants) })}
      </Button>
    </>
  ) : (
    <>
      <Button onClick={onClose} disabled={pending}>
        {t('common.cancel')}
      </Button>
      <Button variant="primary" onClick={check} disabled={pending || !file}>
        {pending ? t('productImport.checking') : t('productImport.previewButton')}
      </Button>
    </>
  );

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next && !pending) {
          onClose();
        }
      }}
      title={t('productUpdate.title')}
      className="max-w-2xl"
      footer={footer}
    >
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        {failure ? <FormError>{t(`errors.${failure}`)}</FormError> : null}

        {done ? (
          <p className="animate-fade-in text-success" role="status">
            {t('productUpdate.done', {
              variants: n(done.variants),
              prices: n(done.prices),
              barcodes: n(done.barcodes),
            })}
          </p>
        ) : preview ? (
          <div className="animate-fade-in space-y-4">
            {preview.issueCount > 0 ? (
              <SheetIssueList issues={preview.issues} total={preview.issueCount} />
            ) : preview.changeCount === 0 ? (
              <p>{t('productUpdate.nothing', { rows: n(preview.rows) })}</p>
            ) : (
              <>
                <p className="font-medium">
                  {t('productUpdate.summary', {
                    changes: n(preview.changeCount),
                    variants: n(preview.variants),
                  })}
                </p>
                {blocked ? <FormError>{t('productUpdate.needsPricePermission')}</FormError> : null}
                <div className="max-h-80 overflow-y-auto rounded-md border border-border">
                  <Table>
                    <TableHead>
                      <Th>{t('stock.item')}</Th>
                      <Th>{t('productUpdate.field')}</Th>
                      <Th className="text-right">{t('productUpdate.from')}</Th>
                      <Th className="text-right">{t('productUpdate.to')}</Th>
                    </TableHead>
                    <tbody>
                      {preview.changes.map((change) => (
                        <Tr key={`${change.sku}-${change.field}`}>
                          <Td>
                            {change.productName}
                            <span className="block text-xs text-muted-foreground">
                              {change.variantLabel || t('stock.single')} ·{' '}
                              <span lang="en" className="whitespace-nowrap tabular-nums">
                                {change.sku}
                              </span>
                            </span>
                          </Td>
                          <Td>{t(`productUpdate.fields.${change.field}`)}</Td>
                          <Td className="text-right text-muted-foreground tabular-nums">
                            {shown(change.field, change.from)}
                          </Td>
                          <Td className="text-right font-medium tabular-nums">
                            {shown(change.field, change.to)}
                          </Td>
                        </Tr>
                      ))}
                    </tbody>
                  </Table>
                </div>
                {preview.changeCount > preview.changes.length ? (
                  <p className="text-xs text-muted-foreground">
                    {t('productUpdate.more', { shown: n(preview.changes.length) })}
                  </p>
                ) : null}
              </>
            )}
            {preview.ignoredColumns.length > 0 ? (
              <p className="text-xs text-muted-foreground">
                {t('productImport.ignored', { columns: preview.ignoredColumns.join(', ') })}
              </p>
            ) : null}
          </div>
        ) : (
          <>
            <p>{t('productUpdate.intro')}</p>
            <div className="rounded-md bg-surface-muted p-3">
              <a
                href="/api/v1/catalog/export/catalogue"
                download
                className="inline-flex items-center gap-1.5 font-medium text-link hover:underline"
              >
                <Download className="size-4" aria-hidden />
                {t('productUpdate.exportFirst')}
              </a>
              <p className="mt-1 text-xs text-muted-foreground">{t('productUpdate.rules')}</p>
            </div>
            <SheetDropZone
              file={file}
              onPick={(chosen) => {
                setFailure(null);
                setFile(chosen);
              }}
              onRefuse={setFailure}
            />
          </>
        )}
      </div>
    </Dialog>
  );
}
