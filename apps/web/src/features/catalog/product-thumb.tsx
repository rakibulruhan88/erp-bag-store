import type { MediaFile } from '@bag-erp/shared';
import { Film, ImageIcon } from 'lucide-react';
import { MediaThumb } from '@/features/media/media-thumb';

/** The small square beside a name in a list: its picture, or a mark where there is none. */
export function ListThumb({ media }: { media: MediaFile | null }) {
  return (
    <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-surface-muted text-muted-foreground [&_svg]:size-4">
      {media?.kind === 'IMAGE' ? (
        <MediaThumb media={media} />
      ) : media ? (
        <Film aria-hidden />
      ) : (
        <ImageIcon aria-hidden />
      )}
    </span>
  );
}
