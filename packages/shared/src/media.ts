import { z } from 'zod';
import { paginationQuerySchema, pageSchema } from './pagination.js';

export const MEDIA_KINDS = ['IMAGE', 'VIDEO'] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];

/**
 * The only file types the system stores. The server decides the type from the
 * file's own first bytes, never from its name or what the browser claims, so
 * this list is also what the file picker offers.
 */
export const MEDIA_TYPES = {
  'image/jpeg': { kind: 'IMAGE', extension: 'jpg' },
  'image/png': { kind: 'IMAGE', extension: 'png' },
  'image/webp': { kind: 'IMAGE', extension: 'webp' },
  'image/gif': { kind: 'IMAGE', extension: 'gif' },
  'video/mp4': { kind: 'VIDEO', extension: 'mp4' },
  'video/quicktime': { kind: 'VIDEO', extension: 'mov' },
  'video/webm': { kind: 'VIDEO', extension: 'webm' },
} as const satisfies Record<string, { kind: MediaKind; extension: string }>;

export type MediaMimeType = keyof typeof MEDIA_TYPES;

/** For a file input's `accept`. */
export const MEDIA_ACCEPT = Object.keys(MEDIA_TYPES).join(',');

const MB = 1024 * 1024;
export const MAX_IMAGE_BYTES = 20 * MB;
export const MAX_VIDEO_BYTES = 250 * MB;

/** Why a file would be refused, judged by what the browser knows about it. */
export function mediaProblem(file: {
  type: string;
  size: number;
}): 'UNSUPPORTED_FILE' | 'FILE_TOO_LARGE' | 'EMPTY_FILE' | null {
  const known = (MEDIA_TYPES as Record<string, { kind: MediaKind } | undefined>)[file.type];
  if (!known) {
    return 'UNSUPPORTED_FILE';
  }
  if (file.size === 0) {
    return 'EMPTY_FILE';
  }
  return file.size > (known.kind === 'IMAGE' ? MAX_IMAGE_BYTES : MAX_VIDEO_BYTES)
    ? 'FILE_TOO_LARGE'
    : null;
}

export const mediaFileSchema = z.object({
  id: z.uuid(),
  kind: z.enum(MEDIA_KINDS),
  mimeType: z.string(),
  /** The file's name when it was uploaded. For people to read; never a path. */
  name: z.string(),
  sizeBytes: z.number().int().nonnegative(),
  width: z.number().int().nullable(),
  height: z.number().int().nullable(),
  /** Pictures have a small preview; videos do not. */
  hasThumbnail: z.boolean(),
  createdAt: z.iso.datetime(),
});
export type MediaFile = z.infer<typeof mediaFileSchema>;

export const mediaLibraryItemSchema = mediaFileSchema.extend({
  /** How many products and categories show this file. A file in use cannot be deleted. */
  productCount: z.number().int().nonnegative(),
  categoryCount: z.number().int().nonnegative(),
});
export type MediaLibraryItem = z.infer<typeof mediaLibraryItemSchema>;
export const mediaPageSchema = pageSchema(mediaLibraryItemSchema);
export type MediaPage = z.infer<typeof mediaPageSchema>;

export const mediaListQuerySchema = paginationQuerySchema.extend({
  /** Part of a file name. */
  search: z.string().trim().max(100).optional(),
  kind: z.enum(MEDIA_KINDS).optional(),
});
export type MediaListQuery = z.infer<typeof mediaListQuerySchema>;

export const MAX_PRODUCT_MEDIA = 20;

/** The pictures and videos of a product, in the order they are shown. The first is its cover. */
export const mediaIdsSchema = z
  .array(z.uuid())
  .max(MAX_PRODUCT_MEDIA)
  .refine((ids) => new Set(ids).size === ids.length, 'The same file is listed twice');

export const setProductMediaSchema = z.object({ mediaIds: mediaIdsSchema });
export type SetProductMediaInput = z.infer<typeof setProductMediaSchema>;

/** Where the browser loads a file from. Both need a signed-in session. */
export const mediaFileUrl = (id: string) => `/api/v1/media/${id}/file`;
export const mediaThumbnailUrl = (id: string) => `/api/v1/media/${id}/thumbnail`;
