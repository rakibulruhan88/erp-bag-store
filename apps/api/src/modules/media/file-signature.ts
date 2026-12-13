import type { MediaMimeType } from '@bag-erp/shared';

/** How much of a file `sniffMediaType` needs to see. */
export const SIGNATURE_BYTES = 64;

/** MP4 "brands" that mean an ordinary video. HEIC and AVIF pictures share the container and are not in it. */
const MP4_BRANDS = new Set([
  'isom',
  'iso2',
  'iso3',
  'iso4',
  'iso5',
  'iso6',
  'mp41',
  'mp42',
  'avc1',
  'M4V ',
  'M4VH',
  'M4VP',
  'MSNV',
  'dash',
  'mmp4',
  'f4v ',
  '3gp4',
  '3gp5',
]);

const text = (bytes: Buffer, start: number, end: number) => bytes.toString('latin1', start, end);
const startsWith = (bytes: Buffer, signature: number[]) =>
  signature.every((byte, index) => bytes[index] === byte);

/**
 * What a file really is, read from its first bytes. A file's name and the
 * type a browser reports are both chosen by whoever sends it, so neither is
 * consulted. Anything not recognised here is not stored: no SVG, no HTML, no
 * documents.
 */
export function sniffMediaType(head: Buffer): MediaMimeType | null {
  if (startsWith(head, [0xff, 0xd8, 0xff])) {
    return 'image/jpeg';
  }
  if (startsWith(head, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return 'image/png';
  }
  if (text(head, 0, 4) === 'RIFF' && text(head, 8, 12) === 'WEBP') {
    return 'image/webp';
  }
  if (['GIF87a', 'GIF89a'].includes(text(head, 0, 6))) {
    return 'image/gif';
  }
  if (text(head, 4, 8) === 'ftyp') {
    const brand = text(head, 8, 12);
    if (brand === 'qt  ') {
      return 'video/quicktime';
    }
    return MP4_BRANDS.has(brand) ? 'video/mp4' : null;
  }
  // EBML is the container of both WebM and Matroska; only WebM names itself so.
  if (
    startsWith(head, [0x1a, 0x45, 0xdf, 0xa3]) &&
    text(head, 0, SIGNATURE_BYTES).includes('webm')
  ) {
    return 'video/webm';
  }
  return null;
}
