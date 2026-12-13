import { describe, expect, it } from 'vitest';
import { MAX_IMAGE_BYTES, MAX_VIDEO_BYTES, mediaIdsSchema, mediaProblem } from './media.js';

describe('mediaProblem', () => {
  it('accepts pictures and videos of the stored types', () => {
    expect(mediaProblem({ type: 'image/jpeg', size: 1 })).toBeNull();
    expect(mediaProblem({ type: 'video/mp4', size: MAX_VIDEO_BYTES })).toBeNull();
  });

  it('refuses anything else, including pictures that can carry scripts', () => {
    expect(mediaProblem({ type: 'image/svg+xml', size: 10 })).toBe('UNSUPPORTED_FILE');
    expect(mediaProblem({ type: 'application/pdf', size: 10 })).toBe('UNSUPPORTED_FILE');
    expect(mediaProblem({ type: '', size: 10 })).toBe('UNSUPPORTED_FILE');
  });

  it('holds pictures to a smaller limit than videos', () => {
    expect(mediaProblem({ type: 'image/png', size: MAX_IMAGE_BYTES + 1 })).toBe('FILE_TOO_LARGE');
    expect(mediaProblem({ type: 'video/webm', size: MAX_IMAGE_BYTES + 1 })).toBeNull();
    expect(mediaProblem({ type: 'video/webm', size: MAX_VIDEO_BYTES + 1 })).toBe('FILE_TOO_LARGE');
  });

  it('refuses an empty file', () => {
    expect(mediaProblem({ type: 'image/png', size: 0 })).toBe('EMPTY_FILE');
  });
});

describe('mediaIdsSchema', () => {
  const id = (n: number) => `0193a8f0-0000-7000-8000-00000000000${n}`;

  it('keeps the order and refuses a file listed twice', () => {
    expect(mediaIdsSchema.parse([id(2), id(1)])).toEqual([id(2), id(1)]);
    expect(mediaIdsSchema.safeParse([id(1), id(1)]).success).toBe(false);
  });
});
