import { sniffMediaType } from './file-signature.js';

const bytes = (...parts: Array<string | number[]>) =>
  Buffer.concat(
    parts.map((part) =>
      typeof part === 'string' ? Buffer.from(part, 'latin1') : Buffer.from(part),
    ),
  );

describe('sniffMediaType', () => {
  it('recognises the pictures the system stores', () => {
    expect(sniffMediaType(bytes([0xff, 0xd8, 0xff, 0xe0], 'JFIF'))).toBe('image/jpeg');
    expect(sniffMediaType(bytes([0x89], 'PNG', [0x0d, 0x0a, 0x1a, 0x0a]))).toBe('image/png');
    expect(sniffMediaType(bytes('RIFF', [1, 2, 3, 4], 'WEBPVP8 '))).toBe('image/webp');
    expect(sniffMediaType(bytes('GIF89a'))).toBe('image/gif');
  });

  it('recognises the videos the system stores', () => {
    expect(sniffMediaType(bytes([0, 0, 0, 0x18], 'ftypmp42'))).toBe('video/mp4');
    expect(sniffMediaType(bytes([0, 0, 0, 0x14], 'ftypqt  '))).toBe('video/quicktime');
    expect(sniffMediaType(bytes([0x1a, 0x45, 0xdf, 0xa3], [0x9f, 0x42, 0x82, 0x84], 'webm'))).toBe(
      'video/webm',
    );
  });

  it('refuses what only looks similar', () => {
    // HEIC and AVIF pictures use the MP4 container.
    expect(sniffMediaType(bytes([0, 0, 0, 0x18], 'ftypheic'))).toBeNull();
    expect(sniffMediaType(bytes([0, 0, 0, 0x18], 'ftypavif'))).toBeNull();
    // Matroska shares WebM's first bytes.
    expect(sniffMediaType(bytes([0x1a, 0x45, 0xdf, 0xa3], 'matroska'))).toBeNull();
    // A wave file is RIFF but not WebP.
    expect(sniffMediaType(bytes('RIFF', [1, 2, 3, 4], 'WAVEfmt '))).toBeNull();
  });

  it('refuses files that can carry scripts, and anything unknown', () => {
    expect(sniffMediaType(bytes('<svg xmlns="http://www.w3.org/2000/svg">'))).toBeNull();
    expect(sniffMediaType(bytes('<!doctype html><script>'))).toBeNull();
    expect(sniffMediaType(bytes('%PDF-1.7'))).toBeNull();
    expect(sniffMediaType(bytes('MZ', [0x90, 0]))).toBeNull();
    expect(sniffMediaType(Buffer.alloc(0))).toBeNull();
  });
});
