'use client';

import { MAX_PRODUCT_MEDIA, mediaFileUrl, type MediaFile } from '@bag-erp/shared';
import { ChevronLeft, ChevronRight, ImagePlus, Plus, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { cn } from '@/lib/cn';
import { MediaPicker } from './media-picker';
import { MediaThumb } from './media-thumb';

const controlClass =
  'flex size-6 items-center justify-center rounded-md bg-surface text-foreground shadow-button transition-colors duration-150 ease-standard hover:bg-surface-hover disabled:opacity-40 [&_svg]:size-3.5';

/**
 * The pictures and videos of a product, in display order: the first, shown
 * larger, is the cover. Files are added through the file picker, reordered by
 * dragging or with the arrows, and taken off with the cross. Taking a file
 * off a product leaves it in the library.
 */
export function MediaGallery({
  items,
  onChange,
  editable,
  disabled = false,
}: {
  items: MediaFile[];
  onChange: (items: MediaFile[]) => void;
  editable: boolean;
  /** While a change is being saved. */
  disabled?: boolean;
}) {
  const t = useTranslations();
  const [picking, setPicking] = useState(false);
  const [previewing, setPreviewing] = useState<MediaFile | null>(null);
  const [dragged, setDragged] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);

  function move(from: number, to: number) {
    if (to < 0 || to >= items.length || from === to) {
      return;
    }
    const next = [...items];
    const [taken] = next.splice(from, 1);
    if (taken) {
      next.splice(to, 0, taken);
      onChange(next);
    }
  }

  const picker = editable ? (
    // Mounted only while open, so each visit starts from the current choice.
    picking ? (
      <MediaPicker
        open
        onOpenChange={setPicking}
        initial={items}
        max={MAX_PRODUCT_MEDIA}
        onDone={onChange}
      />
    ) : null
  ) : null;

  if (items.length === 0) {
    return (
      <>
        <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border-strong bg-surface-muted px-4 py-8 text-center">
          <ImagePlus className="size-5 text-muted-foreground" aria-hidden />
          <p className="text-muted-foreground">{t('media.empty')}</p>
          {editable ? (
            <Button onClick={() => setPicking(true)} disabled={disabled}>
              {t('media.add')}
            </Button>
          ) : null}
        </div>
        {picker}
      </>
    );
  }

  return (
    <>
      <ul className="grid grid-cols-3 gap-3 sm:grid-cols-5 lg:grid-cols-6">
        {items.map((media, index) => (
          <li
            key={media.id}
            draggable={editable && !disabled}
            onDragStart={(event) => {
              event.dataTransfer.effectAllowed = 'move';
              setDragged(index);
            }}
            onDragOver={(event) => {
              if (dragged !== null) {
                event.preventDefault();
                setOver(index);
              }
            }}
            onDrop={(event) => {
              event.preventDefault();
              if (dragged !== null) {
                move(dragged, index);
              }
            }}
            onDragEnd={() => {
              setDragged(null);
              setOver(null);
            }}
            className={cn(
              'group relative aspect-square overflow-hidden rounded-lg border bg-surface-muted transition-opacity duration-150 ease-standard',
              index === 0 && 'col-span-2 row-span-2',
              dragged === index && 'opacity-40',
              over === index && dragged !== null && dragged !== index
                ? 'border-focus outline-2 -outline-offset-1 outline-focus'
                : 'border-border',
              editable && !disabled && 'cursor-grab active:cursor-grabbing',
            )}
          >
            <button
              type="button"
              className="block size-full"
              aria-label={t('media.preview', { name: media.name })}
              onClick={() => setPreviewing(media)}
            >
              <MediaThumb media={media} />
            </button>

            {index === 0 ? (
              <span className="pointer-events-none absolute right-1.5 bottom-1.5 rounded-md bg-black/65 px-1.5 py-0.5 text-xs font-medium text-white">
                {t('media.cover')}
              </span>
            ) : null}

            {editable ? (
              // Shown while pointing at or tabbing into the tile; always on
              // screens that cannot hover.
              <span className="absolute top-1.5 right-1.5 flex gap-1 opacity-0 transition-opacity duration-150 ease-standard group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
                <button
                  type="button"
                  className={controlClass}
                  aria-label={`${t('media.moveEarlier')}: ${media.name}`}
                  disabled={disabled || index === 0}
                  onClick={() => move(index, index - 1)}
                >
                  <ChevronLeft aria-hidden />
                </button>
                <button
                  type="button"
                  className={controlClass}
                  aria-label={`${t('media.moveLater')}: ${media.name}`}
                  disabled={disabled || index === items.length - 1}
                  onClick={() => move(index, index + 1)}
                >
                  <ChevronRight aria-hidden />
                </button>
                <button
                  type="button"
                  className={controlClass}
                  aria-label={`${t('media.removeFromProduct')}: ${media.name}`}
                  disabled={disabled}
                  onClick={() => onChange(items.filter((item) => item.id !== media.id))}
                >
                  <X aria-hidden />
                </button>
              </span>
            ) : null}
          </li>
        ))}

        {editable && items.length < MAX_PRODUCT_MEDIA ? (
          <li>
            <button
              type="button"
              disabled={disabled}
              onClick={() => setPicking(true)}
              aria-label={t('media.add')}
              className="flex aspect-square w-full items-center justify-center rounded-lg border border-dashed border-border-strong bg-surface-muted text-muted-foreground transition-colors duration-150 ease-standard hover:bg-surface-hover hover:text-foreground disabled:opacity-50"
            >
              <Plus className="size-5" aria-hidden />
            </button>
          </li>
        ) : null}
      </ul>

      {picker}

      <Dialog
        open={previewing !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPreviewing(null);
          }
        }}
        title={previewing?.name ?? ''}
        className="max-w-3xl"
      >
        {previewing ? (
          <div className="flex min-h-0 flex-1 items-center justify-center bg-surface-muted p-3">
            {previewing.kind === 'VIDEO' ? (
              <video
                src={mediaFileUrl(previewing.id)}
                controls
                playsInline
                className="max-h-[70dvh] max-w-full rounded-md"
              />
            ) : (
              // The full file, straight from the API behind the visitor's session.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={mediaFileUrl(previewing.id)}
                alt={previewing.name}
                className="max-h-[70dvh] max-w-full rounded-md object-contain"
              />
            )}
          </div>
        ) : null}
      </Dialog>
    </>
  );
}
