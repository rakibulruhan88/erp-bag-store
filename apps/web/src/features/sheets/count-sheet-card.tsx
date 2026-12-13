'use client';

import { countSheetResultSchema, type CountSheetResult } from '@bag-erp/shared';
import { Download } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormError } from '@/components/ui/form-error';
import type { ErrorKey } from '@/lib/api-error';
import { formatNumber } from '@/lib/format';
import { sendSheet, UploadError } from '@/lib/upload';
import { SheetDropZone } from './sheet-drop-zone';
import { SheetIssueList } from './sheet-issue-list';

/**
 * Counting on paper or in Excel: download every item with an empty Counted
 * column, fill it in, send it back. Numbers from the sheet replace what was
 * counted of those items; rows left empty change nothing.
 */
export function CountSheetCard({
  countId,
  locationId,
  onApplied,
}: {
  countId: string;
  locationId: string;
  onApplied: () => void;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<CountSheetResult | null>(null);
  const [failure, setFailure] = useState<ErrorKey | null>(null);
  const [pending, setPending] = useState(false);

  async function apply() {
    if (!file) {
      return;
    }
    setPending(true);
    setFailure(null);
    setResult(null);
    try {
      const answer = await sendSheet(`/api/v1/inventory/sheets/count/${countId}`, file, (body) =>
        countSheetResultSchema.parse(body),
      );
      setResult(answer);
      if (answer.applied) {
        setFile(null);
        onApplied();
      }
    } catch (error) {
      setFailure(error instanceof UploadError ? error.key : 'UNEXPECTED');
    } finally {
      setPending(false);
    }
  }

  return (
    <Card className="space-y-3 p-4">
      <h2 className="text-sm font-semibold">{t('countSheet.title')}</h2>
      <p className="text-muted-foreground">{t('countSheet.hint')}</p>
      <a
        href={`/api/v1/inventory/sheets/count?locationId=${encodeURIComponent(locationId)}`}
        download
        className="inline-flex items-center gap-1.5 font-medium text-link hover:underline"
      >
        <Download className="size-4" aria-hidden />
        {t('countSheet.download')}
      </a>
      <SheetDropZone
        compact
        file={file}
        onPick={(chosen) => {
          setFailure(null);
          setResult(null);
          setFile(chosen);
        }}
        onRefuse={setFailure}
      />
      {failure ? <FormError>{t(`errors.${failure}`)}</FormError> : null}
      {result?.applied ? (
        <p role="status" className="animate-fade-in text-success">
          {t('countSheet.applied', { count: formatNumber(result.lines, locale) })}
        </p>
      ) : null}
      {result && !result.applied ? (
        result.issueCount > 0 ? (
          <SheetIssueList issues={result.issues} total={result.issueCount} />
        ) : (
          <p className="text-muted-foreground">{t('countSheet.empty')}</p>
        )
      ) : null}
      <Button className="w-full" onClick={apply} disabled={!file || pending}>
        {pending ? t('countSheet.applying') : t('countSheet.apply')}
      </Button>
    </Card>
  );
}
