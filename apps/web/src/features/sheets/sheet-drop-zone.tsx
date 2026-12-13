'use client';

import { IMPORT_MAX_BYTES } from '@bag-erp/shared';
import { FileSpreadsheet } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import type { ErrorKey } from '@/lib/api-error';
import { cn } from '@/lib/cn';
import { formatFileSize } from '@/lib/format';

export const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/**
 * Choose an Excel file with a button or by dropping it here. Refuses
 * anything that is not .xlsx or is too large before it is sent.
 */
export function SheetDropZone({
  file,
  onPick,
  onRefuse,
  compact = false,
}: {
  file: File | null;
  onPick: (file: File) => void;
  onRefuse: (reason: ErrorKey) => void;
  compact?: boolean;
}) {
  const t = useTranslations('productImport');
  const locale = useLocale();
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  function pick(chosen: File | undefined) {
    if (!chosen) {
      return;
    }
    if (chosen.size > IMPORT_MAX_BYTES) {
      onRefuse('FILE_TOO_LARGE');
      return;
    }
    if (!chosen.name.toLowerCase().endsWith('.xlsx') && chosen.type !== XLSX_TYPE) {
      onRefuse('IMPORT_NOT_XLSX');
      return;
    }
    onPick(chosen);
  }

  return (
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
        'flex flex-col items-center gap-2 rounded-lg border border-dashed px-4 text-center transition-colors duration-150 ease-standard',
        compact ? 'py-4' : 'py-8',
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
          <p className="text-xs text-muted-foreground">{formatFileSize(file.size, locale)}</p>
          <Button size="sm" variant="ghost" onClick={() => input.current?.click()}>
            {t('change')}
          </Button>
        </>
      ) : (
        <>
          <Button onClick={() => input.current?.click()}>{t('choose')}</Button>
          <p className="text-muted-foreground">{t('dropHint')}</p>
        </>
      )}
    </div>
  );
}
