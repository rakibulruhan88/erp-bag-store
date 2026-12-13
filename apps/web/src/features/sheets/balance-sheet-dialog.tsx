'use client';

import {
  balanceSheetPreviewSchema,
  balanceSheetResultSchema,
  type BalanceParty,
  type BalanceSheetPreview,
  type BalanceSheetResult,
} from '@bag-erp/shared';
import { CircleCheck, Download, Upload } from 'lucide-react';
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
 * Customers or suppliers from the paper books, with what was owed, in one
 * go: download the sheet, fill it in, send it back, check, add.
 */
export function BalanceSheetButton({ party }: { party: BalanceParty }) {
  const t = useTranslations('balanceSheet');
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Upload aria-hidden />
        {t('button')}
      </Button>
      {open ? <BalanceSheetDialog party={party} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function BalanceSheetDialog({ party, onClose }: { party: BalanceParty; onClose: () => void }) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<BalanceSheetPreview | null>(null);
  const [done, setDone] = useState<BalanceSheetResult | null>(null);
  const [failure, setFailure] = useState<ErrorKey | null>(null);
  const [pending, setPending] = useState(false);
  const n = (value: number) => formatNumber(value, locale);
  const money = (value: string) => formatMoney(value, locale);
  const customers = party === 'customers';
  const base = `/api/v1/opening-balances/${party}`;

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
          sendSheet(`${base}/preview`, file, (body) => balanceSheetPreviewSchema.parse(body)),
        ),
      );
    }
  }

  async function enter() {
    if (file) {
      const result = await run(() =>
        sendSheet(base, file, (body) => balanceSheetResultSchema.parse(body)),
      );
      if (result) {
        setDone(result);
        router.refresh();
      }
    }
  }

  const footer = done ? (
    <Button variant="primary" onClick={onClose} autoFocus>
      {t('common.done')}
    </Button>
  ) : preview ? (
    <>
      <Button onClick={() => setPreview(null)} disabled={pending}>
        {t('productImport.back')}
      </Button>
      <Button
        variant="primary"
        onClick={enter}
        disabled={pending || preview.issueCount > 0 || preview.rows === 0}
        className="min-w-24"
      >
        {pending
          ? t('balanceSheet.entering')
          : t(customers ? 'balanceSheet.enterCustomers' : 'balanceSheet.enterSuppliers', {
              count: n(preview.rows),
            })}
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
      title={t(customers ? 'balanceSheet.titleCustomers' : 'balanceSheet.titleSuppliers')}
      className="max-w-2xl"
      footer={footer}
    >
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        {failure ? <FormError>{t(`errors.${failure}`)}</FormError> : null}

        {done ? (
          <div className="flex flex-col items-center px-6 py-8 text-center">
            <CircleCheck className="size-8 text-success" aria-hidden />
            <p className="mt-3 font-semibold">
              {t(customers ? 'balanceSheet.doneCustomers' : 'balanceSheet.doneSuppliers', {
                count: n(done.created),
                total: money(done.total),
              })}
            </p>
          </div>
        ) : preview ? (
          <div className="space-y-4">
            {preview.issueCount > 0 ? (
              <SheetIssueList issues={preview.issues} total={preview.issueCount} />
            ) : (
              <>
                <p className="font-medium">
                  {t(
                    customers ? 'balanceSheet.summaryCustomers' : 'balanceSheet.summarySuppliers',
                    {
                      rows: n(preview.rows),
                      withBalance: n(preview.withBalance),
                      total: money(preview.total),
                    },
                  )}
                </p>
                <div className="max-h-72 overflow-y-auto rounded-md border border-border">
                  <Table>
                    <TableHead>
                      <Th>{t('balanceSheet.name')}</Th>
                      <Th>{t('balanceSheet.phone')}</Th>
                      <Th className="text-right">
                        {t(customers ? 'balanceSheet.owes' : 'balanceSheet.weOwe')}
                      </Th>
                    </TableHead>
                    <tbody>
                      {preview.examples.map((person, index) => (
                        <Tr key={`${person.name}-${index}`}>
                          <Td>{person.name}</Td>
                          <Td lang="en" className="whitespace-nowrap tabular-nums">
                            {person.phone ?? '—'}
                          </Td>
                          <Td className="text-right tabular-nums">{money(person.balance)}</Td>
                        </Tr>
                      ))}
                    </tbody>
                  </Table>
                </div>
                {preview.rows > preview.examples.length ? (
                  <p className="text-xs text-muted-foreground">
                    {t('balanceSheet.more', { shown: n(preview.examples.length) })}
                  </p>
                ) : null}
              </>
            )}
          </div>
        ) : (
          <>
            <p>{t(customers ? 'balanceSheet.introCustomers' : 'balanceSheet.introSuppliers')}</p>
            <div className="rounded-md bg-surface-muted p-3">
              <a
                href={`${base}/template`}
                download
                className="inline-flex items-center gap-1.5 font-medium text-link hover:underline"
              >
                <Download className="size-4" aria-hidden />
                {t('balanceSheet.download')}
              </a>
              <p className="mt-1 text-xs text-muted-foreground">
                {t(customers ? 'balanceSheet.rulesCustomers' : 'balanceSheet.rulesSuppliers')}
              </p>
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
