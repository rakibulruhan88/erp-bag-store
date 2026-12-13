'use client';

import { MEDIA_ACCEPT, mediaProblem } from '@bag-erp/shared';
import { CircleAlert, Upload, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import type { ErrorKey } from '@/lib/api-error';
import { formatNumber } from '@/lib/format';
import { uploadMedia, UploadError } from '@/lib/upload';

const UPLOADS_AT_ONCE = 3;

interface Failure {
  key: string;
  name: string;
  error: ErrorKey;
}

/**
 * Upload for the Files page: the button, and the area files can be dropped
 * on (`children`). Files go up a few at a time; the list refreshes when they
 * are all done, and any that were refused are listed with the reason.
 */
export function FileUploadArea({ children }: { children: ReactNode }) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [failures, setFailures] = useState<Failure[]>([]);
  const [dragging, setDragging] = useState(false);
  const aborts = useRef(new Set<() => void>());

  useEffect(() => {
    const running = aborts.current;
    return () => {
      for (const abort of running) {
        abort();
      }
    };
  }, []);

  async function upload(files: File[]) {
    if (files.length === 0) {
      return;
    }
    const refused: Failure[] = [];
    const queue: File[] = [];
    for (const file of files) {
      const problem = mediaProblem(file);
      if (problem) {
        refused.push({ key: crypto.randomUUID(), name: file.name, error: problem });
      } else {
        queue.push(file);
      }
    }
    const total = queue.length;
    let done = 0;
    setProgress(total > 0 ? { done, total } : null);

    const worker = async () => {
      for (let file = queue.shift(); file; file = queue.shift()) {
        const upload = uploadMedia(file, () => undefined);
        aborts.current.add(upload.abort);
        try {
          await upload.done;
        } catch (error) {
          refused.push({
            key: crypto.randomUUID(),
            name: file.name,
            error: error instanceof UploadError ? error.key : 'UNEXPECTED',
          });
        } finally {
          aborts.current.delete(upload.abort);
          done += 1;
          setProgress({ done, total });
        }
      }
    };
    await Promise.all(Array.from({ length: UPLOADS_AT_ONCE }, worker));

    setFailures((list) => [...refused, ...list]);
    setProgress(null);
    router.refresh();
  }

  return (
    <div
      className="space-y-3"
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes('Files')) {
          event.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setDragging(false);
        }
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        void upload([...event.dataTransfer.files]);
      }}
    >
      <div className="flex flex-wrap items-center gap-3">
        <input
          ref={input}
          type="file"
          accept={MEDIA_ACCEPT}
          multiple
          hidden
          onChange={(event) => {
            void upload([...(event.target.files ?? [])]);
            event.target.value = '';
          }}
        />
        <Button
          variant="primary"
          onClick={() => input.current?.click()}
          disabled={progress !== null}
        >
          <Upload aria-hidden />
          {t('files.upload')}
        </Button>
        <span className="text-muted-foreground" role="status">
          {progress
            ? t('files.uploading', {
                done: formatNumber(progress.done, locale),
                total: formatNumber(progress.total, locale),
              })
            : t('files.dropHint')}
        </span>
      </div>

      {failures.length > 0 ? (
        <ul className="space-y-1.5" aria-live="polite">
          {failures.map((item) => (
            <li
              key={item.key}
              className="flex animate-fade-in items-start gap-2 rounded-md bg-danger-subtle px-3 py-2 text-danger"
            >
              <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="font-medium break-all">{item.name}</span>
                <span className="block">{t(`errors.${item.error}`)}</span>
              </span>
              <button
                type="button"
                aria-label={t('common.close')}
                className="rounded-md p-0.5 transition-colors duration-150 hover:bg-danger/10"
                onClick={() => setFailures((list) => list.filter((had) => had.key !== item.key))}
              >
                <X className="size-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      <div
        className={
          dragging
            ? 'rounded-lg outline-2 outline-offset-2 outline-focus transition-[outline-color] duration-150'
            : 'rounded-lg outline-2 outline-offset-2 outline-transparent transition-[outline-color] duration-150'
        }
      >
        {children}
      </div>
    </div>
  );
}
