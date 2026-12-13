'use client';

import {
  MAX_IMAGE_BYTES,
  MAX_VIDEO_BYTES,
  MEDIA_ACCEPT,
  mediaProblem,
  type MediaFile,
  type MediaKind,
} from '@bag-erp/shared';
import { Check, CircleAlert, ImageOff, Search, Upload as UploadIcon, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type DragEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import type { ErrorKey } from '@/lib/api-error';
import { browserApi } from '@/lib/browser-api';
import { cn } from '@/lib/cn';
import { formatFileSize, formatNumber } from '@/lib/format';
import { uploadMedia, UploadError, type Upload } from '@/lib/upload';
import { MediaThumb, mediaTypeLabel } from './media-thumb';

const PAGE_SIZE = 36;
const UPLOADS_AT_ONCE = 3;
const MB = 1024 * 1024;

interface PendingUpload {
  key: string;
  name: string;
  /** 0 to 1. */
  progress: number;
  error: ErrorKey | null;
}

interface LibraryPage {
  /** Which search and filter these files answer. */
  query: string;
  items: MediaFile[];
  page: number;
  totalPages: number;
}

/**
 * The file picker: browse everything already uploaded, upload more by button
 * or by dropping files in, tick the ones wanted and confirm. New uploads are
 * ticked as they arrive. `onDone` gets the whole choice, earlier picks first.
 */
export function MediaPicker({
  open,
  onOpenChange,
  initial,
  max,
  only,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Files already chosen; they open ticked. */
  initial: MediaFile[];
  /** With 1, choosing a file replaces the choice. */
  max: number;
  /** Offer only pictures, or only videos. */
  only?: MediaKind;
  onDone: (chosen: MediaFile[]) => void;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const [chosen, setChosen] = useState<MediaFile[]>(initial);

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('media.pickerTitle')}
      className="h-[44rem] max-w-4xl"
      footer={
        <>
          <span className="mr-auto text-muted-foreground" role="status">
            {t('media.selectedCount', { count: formatNumber(chosen.length, locale) })}
          </span>
          <Button onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
          <Button
            variant="primary"
            onClick={() => {
              onDone(chosen);
              onOpenChange(false);
            }}
          >
            {t('media.done')}
          </Button>
        </>
      }
    >
      <Library chosen={chosen} setChosen={setChosen} max={max} only={only} />
    </Dialog>
  );
}

function Library({
  chosen,
  setChosen,
  max,
  only,
}: {
  chosen: MediaFile[];
  setChosen: (update: (current: MediaFile[]) => MediaFile[]) => void;
  max: number;
  only?: MediaKind;
}) {
  const t = useTranslations();
  const locale = useLocale();

  const [searchText, setSearchText] = useState('');
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState<MediaKind | ''>(only ?? '');
  const [library, setLibrary] = useState<LibraryPage | null>(null);
  const [failedQuery, setFailedQuery] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);

  const [uploads, setUploads] = useState<PendingUpload[]>([]);
  /** Uploaded in this visit: shown first whatever the search says. */
  const [fresh, setFresh] = useState<MediaFile[]>([]);
  const [dragging, setDragging] = useState(false);

  const fileInput = useRef<HTMLInputElement>(null);
  const searchTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const running = useRef(new Set<Upload>());

  const query = `${kind}|${search}`;
  const current = library?.query === query ? library : null;
  const failed = failedQuery === query;
  const loading = !current && !failed;

  useEffect(() => {
    let stale = false;
    browserApi
      .GET('/api/v1/media', {
        params: {
          query: {
            page: 1,
            pageSize: PAGE_SIZE,
            search: search || undefined,
            kind: kind || undefined,
          },
        },
      })
      .then(({ data }) => {
        if (stale) {
          return;
        }
        if (data) {
          setLibrary({ query, items: data.items, page: 1, totalPages: data.meta.totalPages });
          setFailedQuery(null);
        } else {
          setFailedQuery(query);
        }
      })
      .catch(() => {
        if (!stale) {
          setFailedQuery(query);
        }
      });
    return () => {
      stale = true;
    };
  }, [query, search, kind, attempt]);

  // Leaving the picker stops whatever is still on its way up.
  useEffect(() => {
    const uploadsInFlight = running.current;
    return () => {
      clearTimeout(searchTimer.current);
      for (const upload of uploadsInFlight) {
        upload.abort();
      }
    };
  }, []);

  async function loadMore() {
    if (!current) {
      return;
    }
    setLoadingMore(true);
    try {
      const { data } = await browserApi.GET('/api/v1/media', {
        params: {
          query: {
            page: current.page + 1,
            pageSize: PAGE_SIZE,
            search: search || undefined,
            kind: kind || undefined,
          },
        },
      });
      if (data) {
        setLibrary((previous) =>
          previous?.query === query
            ? {
                ...previous,
                page: previous.page + 1,
                totalPages: data.meta.totalPages,
                items: [
                  ...previous.items,
                  ...data.items.filter((item) => !previous.items.some((had) => had.id === item.id)),
                ],
              }
            : previous,
        );
      }
    } finally {
      setLoadingMore(false);
    }
  }

  function toggle(media: MediaFile) {
    setChosen((list) =>
      list.some((item) => item.id === media.id)
        ? list.filter((item) => item.id !== media.id)
        : max === 1
          ? [media]
          : list.length < max
            ? [...list, media]
            : list,
    );
  }

  const patchUpload = (key: string, change: Partial<PendingUpload>) =>
    setUploads((list) => list.map((item) => (item.key === key ? { ...item, ...change } : item)));

  async function uploadOne(key: string, file: File) {
    const upload = uploadMedia(file, (progress) => patchUpload(key, { progress }));
    running.current.add(upload);
    try {
      const media = await upload.done;
      setUploads((list) => list.filter((item) => item.key !== key));
      setFresh((list) => [media, ...list]);
      if (!only || media.kind === only) {
        setChosen((list) => (max === 1 ? [media] : list.length < max ? [...list, media] : list));
      }
    } catch (error) {
      patchUpload(key, { error: error instanceof UploadError ? error.key : 'UNEXPECTED' });
    } finally {
      running.current.delete(upload);
    }
  }

  function addFiles(files: File[]) {
    const queue: Array<{ key: string; file: File }> = [];
    const rows = files.map((file) => {
      const key = crypto.randomUUID();
      // Checked here first so an obvious mistake is answered at once; the
      // server checks the file itself again, properly.
      const error = mediaProblem(file);
      if (!error) {
        queue.push({ key, file });
      }
      return { key, name: file.name, progress: 0, error };
    });
    setUploads((list) => [...rows, ...list]);

    const worker = async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        await uploadOne(next.key, next.file);
      }
    };
    void Promise.all(Array.from({ length: UPLOADS_AT_ONCE }, worker));
  }

  function drop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    addFiles([...event.dataTransfer.files]);
  }

  const failures = uploads.filter((item) => item.error);
  const inFlight = uploads.filter((item) => !item.error);
  const files = [
    ...fresh.filter((item) => !only || item.kind === only),
    ...(current?.items ?? []).filter((item) => !fresh.some((had) => had.id === item.id)),
  ];
  const full = max > 1 && chosen.length >= max;

  return (
    <div
      className="flex min-h-0 flex-1 flex-col"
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
      onDrop={drop}
    >
      <div className="flex flex-wrap gap-2 border-b border-border p-3">
        <div className="relative min-w-48 flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            value={searchText}
            onChange={(event) => {
              const value = event.target.value;
              setSearchText(value);
              clearTimeout(searchTimer.current);
              searchTimer.current = setTimeout(() => setSearch(value.trim()), 300);
            }}
            placeholder={t('media.searchPlaceholder')}
            aria-label={t('media.searchPlaceholder')}
            className="pl-8"
          />
        </div>
        {only ? null : (
          <Select
            value={kind}
            onChange={(event) => setKind(event.target.value as MediaKind | '')}
            aria-label={t('media.kind')}
            className="w-36"
          >
            <option value="">{t('media.kindAll')}</option>
            <option value="IMAGE">{t('media.kindImage')}</option>
            <option value="VIDEO">{t('media.kindVideo')}</option>
          </Select>
        )}
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        <div
          className={cn(
            'flex flex-col items-center gap-1.5 rounded-lg border border-dashed px-4 py-5 text-center transition-colors duration-150 ease-standard',
            dragging ? 'border-focus bg-info-subtle' : 'border-border-strong bg-surface-muted',
          )}
        >
          <input
            ref={fileInput}
            type="file"
            accept={MEDIA_ACCEPT}
            multiple
            hidden
            onChange={(event) => {
              addFiles([...(event.target.files ?? [])]);
              // So the same file can be picked again after a failure.
              event.target.value = '';
            }}
          />
          <Button onClick={() => fileInput.current?.click()}>
            <UploadIcon aria-hidden />
            {t('media.uploadButton')}
          </Button>
          <p className="text-muted-foreground">{t('media.dropHint')}</p>
          <p className="text-xs text-muted-foreground">
            {t('media.accepted', {
              imageMb: formatNumber(MAX_IMAGE_BYTES / MB, locale),
              videoMb: formatNumber(MAX_VIDEO_BYTES / MB, locale),
            })}
          </p>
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
                  <span className="block">{item.error ? t(`errors.${item.error}`) : null}</span>
                </span>
                <button
                  type="button"
                  aria-label={t('common.close')}
                  className="rounded-md p-0.5 transition-colors duration-150 hover:bg-danger/10"
                  onClick={() => setUploads((list) => list.filter((had) => had.key !== item.key))}
                >
                  <X className="size-4" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        ) : null}

        {full ? (
          <p className="text-muted-foreground" role="status">
            {t('media.maxReached', { max: formatNumber(max, locale) })}
          </p>
        ) : null}

        {failed ? (
          <div className="flex flex-col items-center gap-2 py-10 text-center text-muted-foreground">
            <p>{t('media.loadFailed')}</p>
            <Button size="sm" onClick={() => setAttempt((count) => count + 1)}>
              {t('media.retry')}
            </Button>
          </div>
        ) : null}

        {!failed && !loading && files.length === 0 && inFlight.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-10 text-center text-muted-foreground">
            <ImageOff className="size-5" aria-hidden />
            <p>{search || kind ? t('media.noMatch') : t('media.libraryEmpty')}</p>
          </div>
        ) : null}

        <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
          {inFlight.map((item) => (
            <li key={item.key}>
              <div className="flex aspect-square flex-col justify-end rounded-lg border border-border bg-surface-muted p-2">
                <span className="mb-1.5 text-xs text-muted-foreground">{t('media.uploading')}</span>
                <span
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(item.progress * 100)}
                  aria-label={item.name}
                  className="block h-1 overflow-hidden rounded-full bg-border"
                >
                  <span
                    className="block h-full rounded-full bg-accent transition-[width] duration-200 ease-standard"
                    style={{ width: `${Math.max(4, item.progress * 100)}%` }}
                  />
                </span>
              </div>
              <p className="mt-1 truncate text-xs">{item.name}</p>
            </li>
          ))}

          {files.map((media) => {
            const selected = chosen.some((item) => item.id === media.id);
            return (
              <li key={media.id}>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={selected}
                  aria-label={media.name}
                  disabled={!selected && full}
                  onClick={() => toggle(media)}
                  className={cn(
                    'relative block aspect-square w-full overflow-hidden rounded-lg border bg-surface-muted transition-colors duration-150 ease-standard disabled:cursor-not-allowed disabled:opacity-50',
                    selected
                      ? 'border-focus outline-2 -outline-offset-1 outline-focus'
                      : 'border-border hover:border-border-strong',
                  )}
                >
                  <MediaThumb media={media} />
                  <span
                    className={cn(
                      'absolute top-1.5 left-1.5 flex size-[18px] items-center justify-center rounded-[5px] border transition-colors duration-150',
                      selected
                        ? 'border-accent bg-accent text-accent-foreground'
                        : 'border-border-strong bg-surface',
                    )}
                  >
                    {selected ? <Check className="size-3" strokeWidth={3} aria-hidden /> : null}
                  </span>
                </button>
                <p className="mt-1 truncate text-xs" title={media.name}>
                  {media.name}
                </p>
                <p className="text-xs text-muted-foreground">
                  {mediaTypeLabel(media)} · {formatFileSize(media.sizeBytes, locale)}
                </p>
              </li>
            );
          })}

          {loading
            ? Array.from({ length: 12 }, (_, index) => (
                <li key={index} aria-hidden>
                  <div className="aspect-square animate-pulse rounded-lg bg-surface-muted" />
                </li>
              ))
            : null}
        </ul>

        {current && current.page < current.totalPages ? (
          <div className="flex justify-center pb-1">
            <Button size="sm" onClick={loadMore} disabled={loadingMore}>
              {loadingMore ? t('common.working') : t('media.loadMore')}
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
