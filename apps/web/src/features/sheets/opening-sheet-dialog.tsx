'use client';

import {
  adjustmentSchema,
  openingSheetPreviewSchema,
  type OpeningSheetPreview,
  type StockLocation,
} from '@bag-erp/shared';
import { Download, Upload } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { FormError } from '@/components/ui/form-error';
import { Select } from '@/components/ui/select';
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table';
import type { ErrorKey } from '@/lib/api-error';
import { formatMoney, formatNumber } from '@/lib/format';
import { sendSheet, UploadError } from '@/lib/upload';
import { SheetDropZone } from './sheet-drop-zone';
import { SheetIssueList } from './sheet-issue-list';

/**
 * Opening stock for many items at once: download the sheet of every item for
 * a place, fill in quantities and costs, send it back, check, enter.
 */
export function OpeningSheetButton({ locations }: { locations: StockLocation[] }) {
  const t = useTranslations('openingSheet');
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Upload aria-hidden />
        {t('button')}
      </Button>
      {open ? <OpeningSheetDialog locations={locations} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function OpeningSheetDialog({
  locations,
  onClose,
}: {
  locations: StockLocation[];
  onClose: () => void;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const [locationId, setLocationId] = useState(locations[0]?.id ?? '');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<OpeningSheetPreview | null>(null);
  const [failure, setFailure] = useState<ErrorKey | null>(null);
  const [pending, setPending] = useState(false);
  const n = (value: number) => formatNumber(value, locale);
  const query = `locationId=${encodeURIComponent(locationId)}`;
  const location = locations.find((place) => place.id === locationId);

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
      setPreview(
        await run(() =>
          sendSheet(`/api/v1/inventory/sheets/opening/preview?${query}`, file, (body) =>
            openingSheetPreviewSchema.parse(body),
          ),
        ),
      );
    }
  }

  async function enter() {
    if (file) {
      const adjustment = await run(() =>
        sendSheet(`/api/v1/inventory/sheets/opening?${query}`, file, (body) =>
          adjustmentSchema.parse(body),
        ),
      );
      if (adjustment) {
        router.push(`/inventory/adjustments/${adjustment.id}`);
      }
    }
  }

  const footer = preview ? (
    <>
      <Button onClick={() => setPreview(null)} disabled={pending}>
        {t('productImport.back')}
      </Button>
      <Button
        variant="primary"
        onClick={enter}
        disabled={pending || preview.issueCount > 0 || preview.lines === 0}
      >
        {pending
          ? t('openingSheet.entering')
          : t('openingSheet.enter', { count: n(preview.lines) })}
      </Button>
    </>
  ) : (
    <>
      <Button onClick={onClose} disabled={pending}>
        {t('common.cancel')}
      </Button>
      <Button variant="primary" onClick={check} disabled={pending || !file || !locationId}>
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
      title={t('openingSheet.title')}
      className="max-w-2xl"
      footer={footer}
    >
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        {failure ? <FormError>{t(`errors.${failure}`)}</FormError> : null}

        {preview ? (
          <div className="animate-fade-in space-y-4">
            {preview.issueCount > 0 ? (
              <SheetIssueList issues={preview.issues} total={preview.issueCount} />
            ) : (
              <>
                <p className="font-medium">
                  {t('openingSheet.summary', {
                    lines: n(preview.lines),
                    units: n(preview.units),
                    location: location?.name ?? '',
                  })}
                </p>
                {preview.costedLines < preview.lines ? (
                  <p className="text-muted-foreground">
                    {t('openingSheet.uncosted', { count: n(preview.lines - preview.costedLines) })}
                  </p>
                ) : null}
                <div className="max-h-72 overflow-y-auto rounded-md border border-border">
                  <Table>
                    <TableHead>
                      <Th>{t('stock.item')}</Th>
                      <Th className="text-right">{t('openingSheet.quantity')}</Th>
                      <Th className="text-right">{t('opening.unitCost')}</Th>
                    </TableHead>
                    <tbody>
                      {preview.examples.map((line) => (
                        <Tr key={line.sku}>
                          <Td>
                            {line.productName}
                            <span className="block text-xs text-muted-foreground">
                              {line.variantLabel || t('stock.single')} ·{' '}
                              <span lang="en" className="whitespace-nowrap tabular-nums">
                                {line.sku}
                              </span>
                            </span>
                          </Td>
                          <Td className="text-right tabular-nums">{n(line.quantity)}</Td>
                          <Td className="text-right tabular-nums">
                            {line.unitCost ? formatMoney(line.unitCost, locale) : '—'}
                          </Td>
                        </Tr>
                      ))}
                    </tbody>
                  </Table>
                </div>
                {preview.lines > preview.examples.length ? (
                  <p className="text-xs text-muted-foreground">
                    {t('openingSheet.more', { shown: n(preview.examples.length) })}
                  </p>
                ) : null}
              </>
            )}
          </div>
        ) : (
          <>
            <p>{t('openingSheet.intro')}</p>
            <label className="block space-y-1">
              <span className="block">{t('counts.whereLabel')}</span>
              <Select value={locationId} onChange={(event) => setLocationId(event.target.value)}>
                {locations.map((place) => (
                  <option key={place.id} value={place.id}>
                    {place.name}
                  </option>
                ))}
              </Select>
            </label>
            <div className="rounded-md bg-surface-muted p-3">
              <a
                href={`/api/v1/inventory/sheets/opening?${query}`}
                download
                className="inline-flex items-center gap-1.5 font-medium text-link hover:underline"
              >
                <Download className="size-4" aria-hidden />
                {t('openingSheet.download', { location: location?.name ?? '' })}
              </a>
              <p className="mt-1 text-xs text-muted-foreground">{t('openingSheet.rules')}</p>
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
