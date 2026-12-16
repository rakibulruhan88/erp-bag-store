import { open } from 'node:fs/promises';
import { HttpStatus, Injectable } from '@nestjs/common';
import {
  MAX_IMAGE_BYTES,
  MEDIA_TYPES,
  toOffset,
  toPage,
  type AuthUser,
  type MediaFile,
  type MediaListQuery,
  type MediaPage,
} from '@bag-erp/shared';
import sharp from 'sharp';
import { rejection } from '../../common/errors/reject.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { SIGNATURE_BYTES, sniffMediaType } from './file-signature.js';
import { MediaStorage, type MediaFolder } from './media-storage.js';
import { MEDIA_SELECT, presentMedia } from './media.presenter.js';

/** What the upload interceptor hands over: a file already written to the incoming folder. */
export interface IncomingFile {
  path: string;
  originalname: string;
  size: number;
}

const THUMBNAIL_EDGE = 480;
/** Refuses "decompression bombs": small files that unpack into enormous pictures. */
const MAX_PIXELS = 100_000_000;

const notFound = () => rejection(HttpStatus.NOT_FOUND, 'MEDIA_NOT_FOUND', 'No such file');
const unsupported = (message: string) =>
  rejection(HttpStatus.UNSUPPORTED_MEDIA_TYPE, 'UNSUPPORTED_FILE', message);

/**
 * The media library: every picture and video that has been uploaded.
 *
 * An upload is treated as hostile until proven otherwise. Its type comes from
 * its own bytes, a picture must actually decode, its stored name is random,
 * and its original name is kept only as text to show.
 */
@Injectable()
export class MediaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly storage: MediaStorage,
    private readonly settings: SettingsService,
  ) {}

  async list(query: MediaListQuery): Promise<MediaPage> {
    const where: Prisma.MediaFileWhereInput = {
      ...(query.kind ? { kind: query.kind } : {}),
      ...(query.search ? { name: { contains: query.search, mode: 'insensitive' } } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.mediaFile.findMany({
        where,
        select: { ...MEDIA_SELECT, _count: { select: { products: true, categories: true } } },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...toOffset(query),
      }),
      this.prisma.mediaFile.count({ where }),
    ]);
    return toPage(
      rows.map(({ _count, ...row }) => ({
        ...presentMedia(row),
        productCount: _count.products,
        categoryCount: _count.categories,
      })),
      total,
      query,
    );
  }

  async upload(actor: AuthUser, file: IncomingFile | undefined): Promise<MediaFile> {
    if (!file) {
      throw rejection(HttpStatus.BAD_REQUEST, 'FILE_MISSING', 'Send one file in the "file" field');
    }
    const thumbnailDraft = `${file.path}.thumbnail`;
    try {
      if (file.size === 0) {
        throw rejection(HttpStatus.BAD_REQUEST, 'EMPTY_FILE', 'The file is empty');
      }
      const mimeType = sniffMediaType(await readHead(file.path));
      if (!mimeType) {
        throw unsupported(
          'Only JPEG, PNG, WebP and GIF pictures and MP4, MOV and WebM videos are stored',
        );
      }
      const { kind, extension } = MEDIA_TYPES[mimeType];
      if (kind === 'IMAGE' && file.size > MAX_IMAGE_BYTES) {
        throw rejection(HttpStatus.PAYLOAD_TOO_LARGE, 'FILE_TOO_LARGE', 'The picture is too large');
      }
      const picture = kind === 'IMAGE' ? await readPicture(file.path, thumbnailDraft) : null;

      const storageKey = this.storage.newKey(extension);
      const thumbnailKey = picture ? storageKey.replace(/\.[a-z0-9]+$/, '.webp') : null;
      await this.storage.keep(file.path, 'files', storageKey);
      if (thumbnailKey) {
        await this.storage.keep(thumbnailDraft, 'thumbnails', thumbnailKey);
      }

      try {
        const row = await this.prisma.$transaction(async (tx) => {
          const created = await tx.mediaFile.create({
            data: {
              kind,
              mimeType,
              name: displayName(file.originalname),
              storageKey,
              thumbnailKey,
              sizeBytes: file.size,
              width: picture?.width,
              height: picture?.height,
              uploadedById: actor.id,
            },
            select: MEDIA_SELECT,
          });
          await this.audit.record(
            {
              action: 'media.upload',
              actorUserId: actor.id,
              entityType: 'media',
              entityId: created.id,
              after: { name: created.name, mimeType, sizeBytes: file.size },
            },
            tx,
          );
          return created;
        });
        return presentMedia(row);
      } catch (error) {
        // No row points at them, so the files must not stay either.
        await this.storage.discard(...this.pathsOf(storageKey, thumbnailKey));
        throw error;
      }
    } finally {
      // Whatever happened, nothing is left in the incoming folder.
      await this.storage.discard(file.path, thumbnailDraft);
    }
  }

  /** Where a file is on disk and what to call it when sending it. */
  async locate(
    id: string,
    which: 'file' | 'thumbnail',
  ): Promise<{ path: string; mimeType: string }> {
    const row = await this.prisma.mediaFile.findUnique({
      where: { id },
      select: { mimeType: true, storageKey: true, thumbnailKey: true },
    });
    const folder: MediaFolder = which === 'file' ? 'files' : 'thumbnails';
    const key = which === 'file' ? row?.storageKey : row?.thumbnailKey;
    if (!key || !(await this.storage.exists(folder, key))) {
      throw notFound();
    }
    return {
      path: this.storage.pathOf(folder, key),
      mimeType: which === 'file' ? (row?.mimeType ?? 'application/octet-stream') : 'image/webp',
    };
  }

  async remove(actor: AuthUser, id: string): Promise<void> {
    const inUse = () =>
      rejection(HttpStatus.CONFLICT, 'MEDIA_IN_USE', 'A product or category still shows this file');
    const row = await this.prisma.mediaFile.findUnique({
      where: { id },
      select: {
        name: true,
        mimeType: true,
        sizeBytes: true,
        storageKey: true,
        thumbnailKey: true,
        _count: { select: { products: true, categories: true } },
      },
    });
    if (!row) {
      throw notFound();
    }
    if (row._count.products + row._count.categories > 0) {
      throw inUse();
    }
    const { logoId, iconId } = await this.settings.branding();
    if (id === logoId || id === iconId) {
      throw rejection(
        HttpStatus.CONFLICT,
        'MEDIA_IN_USE',
        "The business's logo or icon is this file",
      );
    }

    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.mediaFile.delete({ where: { id } });
        await this.audit.record(
          {
            action: 'media.delete',
            actorUserId: actor.id,
            entityType: 'media',
            entityId: id,
            before: { name: row.name, mimeType: row.mimeType, sizeBytes: row.sizeBytes },
          },
          tx,
        );
      });
    } catch (error) {
      // A product took the file between the check above and the delete.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
        throw inUse();
      }
      throw error;
    }
    await this.storage.discard(...this.pathsOf(row.storageKey, row.thumbnailKey));
  }

  private pathsOf(storageKey: string, thumbnailKey: string | null): string[] {
    return [
      this.storage.pathOf('files', storageKey),
      ...(thumbnailKey ? [this.storage.pathOf('thumbnails', thumbnailKey)] : []),
    ];
  }
}

async function readHead(path: string): Promise<Buffer> {
  const handle = await open(path, 'r');
  try {
    const { buffer, bytesRead } = await handle.read(
      Buffer.alloc(SIGNATURE_BYTES),
      0,
      SIGNATURE_BYTES,
      0,
    );
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

/**
 * Decodes a picture, which proves it is one, and writes its small preview.
 * The preview is a fresh WebP: it carries none of the original's metadata.
 */
async function readPicture(
  path: string,
  thumbnailPath: string,
): Promise<{ width: number; height: number }> {
  try {
    const image = sharp(path, { limitInputPixels: MAX_PIXELS, failOn: 'error' });
    const { width, height, orientation } = await image.metadata();
    if (!width || !height) {
      throw new Error('No dimensions');
    }
    await image
      .rotate()
      .resize({
        width: THUMBNAIL_EDGE,
        height: THUMBNAIL_EDGE,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 78 })
      .toFile(thumbnailPath);
    // Phone cameras store sideways pictures with a "turn me" note.
    const sideways = (orientation ?? 1) >= 5;
    return sideways ? { width: height, height: width } : { width, height };
  } catch {
    throw unsupported('The picture is damaged, too large in pixels, or not really a picture');
  }
}

/** The uploaded name as plain text to show: no folders, no control characters. */
function displayName(original: string): string {
  const base = original.split(/[\\/]/).at(-1) ?? '';
  const cleaned = base.replace(/\p{Cc}/gu, '').trim();
  return (cleaned || 'file').slice(0, 255);
}
