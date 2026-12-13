import { mediaFileUrl, mediaThumbnailUrl, type MediaFile } from '@bag-erp/shared';
import { Play } from 'lucide-react';
import { cn } from '@/lib/cn';

/**
 * A picture or video shown small, filling whatever box it is put in. A video
 * shows its first frame with a play mark.
 */
export function MediaThumb({ media, className }: { media: MediaFile; className?: string }) {
  if (media.kind === 'VIDEO') {
    return (
      <span className={cn('relative block size-full bg-black', className)}>
        <video
          // The fragment makes the browser paint a frame instead of a black box.
          src={`${mediaFileUrl(media.id)}#t=0.1`}
          preload="metadata"
          muted
          playsInline
          tabIndex={-1}
          className="size-full object-contain"
        />
        <span className="absolute bottom-1.5 left-1.5 flex size-6 items-center justify-center rounded-md bg-black/65 text-white">
          <Play className="size-3 fill-current" aria-hidden />
        </span>
      </span>
    );
  }

  return (
    // These come from the API behind the visitor's session, which Next's image
    // optimiser could not fetch; the API already serves a small WebP preview.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={media.hasThumbnail ? mediaThumbnailUrl(media.id) : mediaFileUrl(media.id)}
      alt=""
      loading="lazy"
      decoding="async"
      draggable={false}
      className={cn('size-full object-contain', className)}
    />
  );
}

/** "JPG", "MP4": the short type name people know a file by. */
export function mediaTypeLabel(media: Pick<MediaFile, 'mimeType'>): string {
  const subtype = media.mimeType.split('/')[1] ?? '';
  return { jpeg: 'JPG', quicktime: 'MOV' }[subtype] ?? subtype.toUpperCase();
}
