'use client';

import {
  IMPORT_MAX_BYTES,
  importPreviewSchema,
  importResultSchema,
  type ImportPreview,
} from '@bag-erp/shared';
import { CircleAlert, Download, FileSpreadsheet, Upload } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { FormError } from '@/components/ui/form-error';
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table';
import type { ErrorKey } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { formatFileSize, formatMoney, formatNumber } from '@/lib/format';
import { sendImport, UploadError } from '@/lib/upload';

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

type Step = { at: 'choose' } | { at: 'preview'; preview: ImportPreview };

/**
 * Bulk import, the way Shopify's product import works: download the example,
 * choose a file, see what it would do, then import. Nothing is saved before
 * the last step, and a file with any problem cannot be imported.
 */
export function ProductImportButton() {
  const t = useTranslations();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Upload aria-hidden />
        {t('productImport.button')}
      </Button>
      {open ? <ImportDialog onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function ImportDialog({ onClose }: { onClose: () => void }) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [step, setStep] = useState<Step>({ at: 'choose' });
  const [failure, setFailure] = useState<ErrorKey | null>(null);
  const [pending, setPending] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [done, setDone] = useState<{ products: number; variants: number } | null>(null);

  const n = (value: number) => formatNumber(value, locale);

  function pick(chosen: File | undefined) {
    setFailure(null);
    if (!chosen) {
      return;
    }
    if (chosen.size > IMPORT_MAX_BYTES) {
      setFailure('FILE_TOO_LARGE');
      return;
    }
    if (!chosen.name.toLowerCase().endsWith('.xlsx') && chosen.type !== XLSX_TYPE) {
      setFailure('IMPORT_NOT_XLSX');
      return;
    }
    setFile(chosen);
  }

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
    if (!file) {
      return;
    }
    const preview = await run(() =>
      sendImport(file, 'preview', (body) => importPreviewSchema.parse(body)),
    );
    if (preview) {
      setStep({ at: 'preview', preview });
    }
  }

  async function commit() {
    if (!file) {
      return;
    }
    const result = await run(() =>
      sendImport(file, 'import', (body) => importResultSchema.parse(body)),
    );
    if (result) {
      setDone(result);
      router.refresh();
    }
  }

  const preview = step.at === 'preview' ? step.preview : null;
  const created = preview
    ? (
        [
          ['createCategories', preview.toCreate.categories],
          ['createSubCategories', preview.toCreate.subCategories],
          ['createBrands', preview.toCreate.brands],
          ['createColors', preview.toCreate.colors],
          ['createSizes', preview.toCreate.sizes],
          ['createMaterials', preview.toCreate.materials],
        ] as const
      ).filter(([, names]) => names.length > 0)
    : [];

  const footer = done ? (
    <Button variant="primary" onClick={onClose}>
      {t('common.close')}
    </Button>
  ) : preview ? (
    <>
      <Button onClick={() => setStep({ at: 'choose' })} disabled={pending}>
        {t('productImport.back')}
      </Button>
      <Button
        variant="primary"
        onClick={commit}
        disabled={pending || preview.issueCount > 0 || preview.products === 0}
      >
        {pending
          ? t('productImport.importing')
          : t('productImport.import', { count: n(preview.products) })}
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
      title={preview && !done ? t('productImport.previewTitle') : t('productImport.title')}
      className="max-w-2xl"
      footer={footer}
    >
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        {failure ? <FormError>{t(`errors.${failure}`)}</FormError> : null}

        {done ? (
          <p className="animate-fade-in text-success" role="status">
            {t('productImport.done', { products: n(done.products), variants: n(done.variants) })}
          </p>
        ) : preview ? (
          <div className="animate-fade-in space-y-4">
            {preview.issueCount > 0 ? (
              <div className="space-y-2">
                <p className="flex gap-2 text-danger">
                  <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <span>
                    {t('productImport.issuesTitle', { count: n(preview.issueCount) })}{' '}
                    {preview.issueCount > preview.issues.length
                      ? t('productImport.issuesMore', { shown: n(preview.issues.length) })
                      : null}
                  </span>
                </p>
                <div className="max-h-80 overflow-y-auto rounded-md border border-border">
                  <Table>
                    <TableHead>
                      <Th className="w-0 text-right">{t('productImport.row')}</Th>
                      <Th>{t('productImport.column')}</Th>
                      <Th>{t('productImport.problem')}</Th>
                    </TableHead>
                    <tbody>
                      {preview.issues.map((issue, index) => (
                        <Tr key={`${issue.row}-${issue.column}-${index}`}>
                          <Td className="text-right tabular-nums">{n(issue.row)}</Td>
                          <Td className="whitespace-nowrap">{issue.column ?? '—'}</Td>
                          <Td>
                            {t(`productImport.issue.${issue.issue}`)}
                            {issue.value ? (
                              <span className="block truncate text-xs text-muted-foreground">
                                “{issue.value}”
                              </span>
                            ) : null}
                          </Td>
                        </Tr>
                      ))}
                    </tbody>
                  </Table>
                </div>
              </div>
            ) : (
              <p className="font-medium">
                {t('productImport.summary', {
                  products: n(preview.products),
                  variants: n(preview.variants),
                })}
              </p>
            )}

            {preview.issueCount === 0 && created.length > 0 ? (
              <div className="space-y-1.5">
                <h3 className="font-semibold">{t('productImport.willCreate')}</h3>
                <dl className="space-y-1">
                  {created.map(([key, names]) => (
                    <div key={key} className="flex gap-2">
                      <dt className="w-28 shrink-0 text-muted-foreground">
                        {t(`productImport.${key}`)}
                      </dt>
                      <dd className="min-w-0">{names.join(', ')}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ) : null}

            {preview.issueCount === 0 && preview.examples.length > 0 ? (
              <div className="space-y-1.5">
                <h3 className="font-semibold">{t('productImport.examplesTitle')}</h3>
                <ul className="divide-y divide-border rounded-md border border-border">
                  {preview.examples.map((example) => (
                    <li key={example.name} className="flex items-center gap-3 px-3 py-2">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{example.name}</span>
                        <span className="block text-xs text-muted-foreground">
                          {example.category} ·{' '}
                          {t('productImport.variantCount', { count: n(example.variants) })}
                        </span>
                      </span>
                      <span className="whitespace-nowrap tabular-nums">
                        {example.minPrice === example.maxPrice
                          ? formatMoney(example.minPrice, locale)
                          : `${formatMoney(example.minPrice, locale)} – ${formatMoney(example.maxPrice, locale)}`}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {preview.ignoredColumns.length > 0 ? (
              <p className="text-xs text-muted-foreground">
                {t('productImport.ignored', { columns: preview.ignoredColumns.join(', ') })}
              </p>
            ) : null}
          </div>
        ) : (
          <>
            <p>{t('productImport.intro')}</p>
            <div className="rounded-md bg-surface-muted p-3">
              <a
                href="/api/v1/catalog/import/template"
                download
                className="inline-flex items-center gap-1.5 font-medium text-link hover:underline"
              >
                <Download className="size-4" aria-hidden />
                {t('productImport.example')}
              </a>
              <p className="mt-1 text-xs text-muted-foreground">{t('productImport.exampleHint')}</p>
            </div>

            <div
              onDragOver={(event) => {
                if (event.dataTransfer.types.includes('Files')) {
                  event.preventDefault();
                  setDragging(true);
                }
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragging(false);
                pick(event.dataTransfer.files[0]);
              }}
              className={cn(
                'flex flex-col items-center gap-2 rounded-lg border border-dashed px-4 py-8 text-center transition-colors duration-150 ease-standard',
                dragging ? 'border-focus bg-info-subtle' : 'border-border-strong',
              )}
            >
              <input
                ref={input}
                type="file"
                accept={`.xlsx,${XLSX_TYPE}`}
                hidden
                onChange={(event) => {
                  pick(event.target.files?.[0]);
                  event.target.value = '';
                }}
              />
              {file ? (
                <>
                  <FileSpreadsheet className="size-6 text-success" aria-hidden />
                  <p className="font-medium break-all">{file.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {formatFileSize(file.size, locale)}
                  </p>
                  <Button size="sm" variant="ghost" onClick={() => input.current?.click()}>
                    {t('productImport.change')}
                  </Button>
                </>
              ) : (
                <>
                  <Button onClick={() => input.current?.click()}>
                    {t('productImport.choose')}
                  </Button>
                  <p className="text-muted-foreground">{t('productImport.dropHint')}</p>
                </>
              )}
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
}
