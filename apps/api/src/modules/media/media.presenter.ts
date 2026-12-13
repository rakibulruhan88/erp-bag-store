import type { MediaFile } from '@bag-erp/shared';
import type { Prisma } from '../../generated/prisma/client.js';

/** The columns of a media file that leave the API. Storage keys never do. */
export const MEDIA_SELECT = {
  id: true,
  kind: true,
  mimeType: true,
  name: true,
  sizeBytes: true,
  width: true,
  height: true,
  thumbnailKey: true,
  createdAt: true,
} satisfies Prisma.MediaFileSelect;

export type MediaRow = Prisma.MediaFileGetPayload<{ select: typeof MEDIA_SELECT }>;

export function presentMedia(row: MediaRow): MediaFile {
  return {
    id: row.id,
    kind: row.kind,
    mimeType: row.mimeType,
    name: row.name,
    sizeBytes: row.sizeBytes,
    width: row.width,
    height: row.height,
    hasThumbnail: row.thumbnailKey !== null,
    createdAt: row.createdAt.toISOString(),
  };
}
