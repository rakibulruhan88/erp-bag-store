import { readdir } from 'node:fs/promises';
import {
  apiErrorSchema,
  categorySchema,
  mediaFileSchema,
  mediaPageSchema,
  PERMISSIONS,
  productPageSchema,
  productSchema,
  type MediaFile,
} from '@bag-erp/shared';
import sharp from 'sharp';
import request from 'supertest';
import { MediaStorage } from '../src/modules/media/media-storage.js';
import { createLocation, signIn, signInWithMfa } from './support/actors.js';
import { createTestApp, createUser, resetDatabase, type TestApp } from './support/app.js';

/** Collects a response body as bytes, whatever its content type. */
const asBytes = (response: request.Response, done: (error: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = [];
  response.on('data', (chunk: Buffer) => chunks.push(chunk));
  response.on('end', () => done(null, Buffer.concat(chunks)));
};

describe('Media library', () => {
  let context: TestApp;
  const http = () => request(context.app.getHttpServer());
  const reasonOf = (body: unknown) => apiErrorSchema.parse(body).reason;

  /** Manages the catalogue everywhere. */
  let manager: string;
  let jpeg: Buffer;
  let png: Buffer;
  /** Enough of an MP4 to be recognised as one. */
  const mp4 = Buffer.concat([
    Buffer.from([0, 0, 0, 0x18]),
    Buffer.from('ftypmp42', 'latin1'),
    Buffer.from([0, 0, 0, 0]),
    Buffer.from('mp42isom', 'latin1'),
    Buffer.alloc(400, 7),
  ]);

  const send = (bytes: Buffer, filename: string, contentType: string, cookie = manager) =>
    http()
      .post('/api/v1/media')
      .set('Cookie', cookie)
      .attach('file', bytes, { filename, contentType });

  async function upload(bytes: Buffer = jpeg, filename = 'bag.jpg'): Promise<MediaFile> {
    const response = await send(bytes, filename, 'application/octet-stream').expect(200);
    return mediaFileSchema.parse(response.body);
  }

  /** Someone who can only look, at one store. */
  async function cashier(): Promise<string> {
    const store = await createLocation(context.prisma, 'S1');
    await createUser(context.prisma, {
      username: 'cashier1',
      permissions: [PERMISSIONS.CATALOG_VIEW],
      locationId: store.id,
    });
    return signIn(context.app, 'cashier1');
  }

  const incoming = () => readdir(context.app.get(MediaStorage).incoming);

  beforeAll(async () => {
    context = await createTestApp();
    const picture = (width: number, height: number) =>
      sharp({ create: { width, height, channels: 3, background: { r: 120, g: 80, b: 40 } } });
    jpeg = await picture(800, 600).jpeg().toBuffer();
    png = await picture(40, 30).png().toBuffer();
  });

  beforeEach(async () => {
    await resetDatabase(context.prisma);
    await createUser(context.prisma, {
      username: 'manager',
      permissions: [PERMISSIONS.CATALOG_VIEW, PERMISSIONS.CATALOG_MANAGE],
    });
    manager = await signInWithMfa(context.app, 'manager');
  });

  afterAll(async () => {
    await context.app.close();
  });

  describe('uploading', () => {
    it('stores a picture with its size in pixels and a small preview', async () => {
      const file = await upload();

      expect(file).toMatchObject({
        kind: 'IMAGE',
        mimeType: 'image/jpeg',
        name: 'bag.jpg',
        sizeBytes: jpeg.length,
        width: 800,
        height: 600,
        hasThumbnail: true,
      });

      const original = await http()
        .get(`/api/v1/media/${file.id}/file`)
        .set('Cookie', manager)
        .buffer()
        .parse(asBytes)
        .expect(200);
      expect(original.headers['content-type']).toBe('image/jpeg');
      expect(Buffer.compare(original.body as Buffer, jpeg)).toBe(0);

      const thumbnail = await http()
        .get(`/api/v1/media/${file.id}/thumbnail`)
        .set('Cookie', manager)
        .buffer()
        .parse(asBytes)
        .expect(200);
      expect(thumbnail.headers['content-type']).toBe('image/webp');
      const preview = await sharp(thumbnail.body as Buffer).metadata();
      expect([preview.format, preview.width, preview.height]).toEqual(['webp', 480, 360]);
    });

    it('sends files so that they are private and cannot run as a page', async () => {
      const file = await upload();

      const response = await http().get(`/api/v1/media/${file.id}/file`).set('Cookie', manager);

      expect(response.headers['cache-control']).toBe('private, max-age=31536000, immutable');
      expect(response.headers['x-content-type-options']).toBe('nosniff');
      expect(response.headers['content-security-policy']).toContain('sandbox');
      expect(response.headers['content-disposition']).toBe('inline');
    });

    it('decides the type from the bytes, not from the name or the claimed type', async () => {
      const response = await send(png, 'really-a-png.jpg', 'image/jpeg').expect(200);

      expect(mediaFileSchema.parse(response.body)).toMatchObject({
        mimeType: 'image/png',
        width: 40,
        height: 30,
      });
    });

    it('stores a video, without a preview', async () => {
      const file = await upload(mp4, 'walkaround.mp4');

      expect(file).toMatchObject({
        kind: 'VIDEO',
        mimeType: 'video/mp4',
        width: null,
        hasThumbnail: false,
        sizeBytes: mp4.length,
      });
      await http().get(`/api/v1/media/${file.id}/thumbnail`).set('Cookie', manager).expect(404);
    });

    it('sends part of a video when a player asks for part', async () => {
      const file = await upload(mp4, 'walkaround.mp4');

      const response = await http()
        .get(`/api/v1/media/${file.id}/file`)
        .set('Cookie', manager)
        .set('Range', 'bytes=4-11')
        .buffer()
        .parse(asBytes)
        .expect(206);

      expect(response.headers['content-range']).toBe(`bytes 4-11/${mp4.length}`);
      expect((response.body as Buffer).toString('latin1')).toBe('ftypmp42');
    });

    it.each([
      [
        'a script dressed as a picture',
        Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
        'logo.svg',
        'image/svg+xml',
      ],
      [
        'a web page named like a picture',
        Buffer.from('<!doctype html><script>alert(1)</script>'),
        'photo.jpg',
        'image/jpeg',
      ],
      ['a document', Buffer.from('%PDF-1.7 not really'), 'catalogue.pdf', 'application/pdf'],
      ['a program', Buffer.from('MZ\u0090\u0000 this is not a picture'), 'setup.png', 'image/png'],
    ])('refuses %s', async (_what, bytes, filename, contentType) => {
      const response = await send(bytes, filename, contentType);

      expect(response.status).toBe(415);
      expect(reasonOf(response.body)).toBe('UNSUPPORTED_FILE');
      expect(await context.prisma.mediaFile.count()).toBe(0);
      expect(await incoming()).toEqual([]);
    });

    it('refuses a picture that starts right but does not decode', async () => {
      const broken = Buffer.concat([jpeg.subarray(0, 24), Buffer.alloc(300, 0x41)]);

      const response = await send(broken, 'broken.jpg', 'image/jpeg');

      expect(response.status).toBe(415);
      expect(reasonOf(response.body)).toBe('UNSUPPORTED_FILE');
      expect(await incoming()).toEqual([]);
    });

    it('refuses an empty file and a request without one', async () => {
      const empty = await send(Buffer.alloc(0), 'empty.jpg', 'image/jpeg');
      expect(empty.status).toBe(400);
      expect(reasonOf(empty.body)).toBe('EMPTY_FILE');

      const none = await http().post('/api/v1/media').set('Cookie', manager).field('note', 'x');
      expect(none.status).toBe(400);
      expect(await incoming()).toEqual([]);
    });

    it('keeps the uploaded name as text only, never as a path', async () => {
      const sneaky = await upload(jpeg, '../../etc/cron.d/evil.jpg');
      const bangla = await upload(jpeg, 'লেদার ব্যাগ ১.jpg');

      expect(sneaky.name).toBe('evil.jpg');
      expect(bangla.name).toBe('লেদার ব্যাগ ১.jpg');
      const rows = await context.prisma.mediaFile.findMany({ select: { storageKey: true } });
      for (const row of rows) {
        expect(row.storageKey).toMatch(/^[a-f0-9]{32}\.jpg$/);
      }
    });

    it('records who uploaded what', async () => {
      const file = await upload();

      const entry = await context.prisma.auditLog.findFirstOrThrow({
        where: { action: 'media.upload' },
      });
      expect(entry.entityId).toBe(file.id);
      expect(entry.after).toMatchObject({ name: 'bag.jpg', mimeType: 'image/jpeg' });
    });
  });

  describe('who may do what', () => {
    it('lets a cashier see a file but not upload, browse or delete', async () => {
      const file = await upload();
      const cookie = await cashier();

      await http().get(`/api/v1/media/${file.id}/file`).set('Cookie', cookie).expect(200);
      await http().get(`/api/v1/media/${file.id}/thumbnail`).set('Cookie', cookie).expect(200);
      await send(jpeg, 'mine.jpg', 'image/jpeg', cookie).expect(403);
      await http().get('/api/v1/media').set('Cookie', cookie).expect(403);
      await http().delete(`/api/v1/media/${file.id}`).set('Cookie', cookie).expect(403);
      expect(await context.prisma.mediaFile.count()).toBe(1);
      expect(await incoming()).toEqual([]);
    });

    it('shows nothing to someone who is not signed in', async () => {
      const file = await upload();

      await http().get(`/api/v1/media/${file.id}/file`).expect(401);
      await http().get(`/api/v1/media/${file.id}/thumbnail`).expect(401);
      await http().post('/api/v1/media').attach('file', jpeg, 'x.jpg').expect(401);
    });
  });

  describe('browsing and deleting', () => {
    const names = async (query: object = {}) =>
      mediaPageSchema
        .parse(
          (await http().get('/api/v1/media').set('Cookie', manager).query(query).expect(200)).body,
        )
        .items.map((item) => item.name);

    it('lists the newest first, and finds by name and kind', async () => {
      await upload(jpeg, 'Black Backpack front.jpg');
      await upload(mp4, 'Black Backpack video.mp4');
      await upload(png, 'লাল ব্যাগ.png');

      expect(await names()).toEqual([
        'লাল ব্যাগ.png',
        'Black Backpack video.mp4',
        'Black Backpack front.jpg',
      ]);
      expect(await names({ search: 'backpack' })).toEqual([
        'Black Backpack video.mp4',
        'Black Backpack front.jpg',
      ]);
      expect(await names({ search: 'ব্যাগ' })).toEqual(['লাল ব্যাগ.png']);
      expect(await names({ kind: 'VIDEO' })).toEqual(['Black Backpack video.mp4']);
      expect(await names({ pageSize: 2, page: 2 })).toEqual(['Black Backpack front.jpg']);
    });

    it('deletes a file no product shows, bytes included', async () => {
      const file = await upload();

      await http().delete(`/api/v1/media/${file.id}`).set('Cookie', manager).expect(204);

      await http().get(`/api/v1/media/${file.id}/file`).set('Cookie', manager).expect(404);
      expect(await context.prisma.mediaFile.count()).toBe(0);
      expect(await context.prisma.auditLog.count({ where: { action: 'media.delete' } })).toBe(1);
      await http().delete(`/api/v1/media/${file.id}`).set('Cookie', manager).expect(404);
    });
  });

  describe('on a product', () => {
    let categoryId: string;

    const product = (overrides: object = {}) => ({
      name: 'Classic Laptop Backpack',
      description: null,
      categoryId,
      brandId: null,
      variants: [
        {
          colorId: null,
          sizeId: null,
          materialId: null,
          barcode: null,
          retailPrice: '1500',
          wholesalePrice: null,
        },
      ],
      ...overrides,
    });
    const create = async (overrides: object = {}) =>
      productSchema.parse(
        (
          await http()
            .post('/api/v1/catalog/products')
            .set('Cookie', manager)
            .send(product(overrides))
            .expect(200)
        ).body,
      );
    const setMedia = (productId: string, mediaIds: string[], cookie = manager) =>
      http()
        .put(`/api/v1/catalog/products/${productId}/media`)
        .set('Cookie', cookie)
        .send({ mediaIds });

    beforeEach(async () => {
      const response = await http()
        .post('/api/v1/catalog/categories')
        .set('Cookie', manager)
        .send({ name: 'Backpacks', parentId: null, isActive: true })
        .expect(200);
      categoryId = categorySchema.parse(response.body).id;
    });

    it('shows pictures and videos in the order given, the first as the cover', async () => {
      const [front, video, back] = [
        await upload(jpeg, 'front.jpg'),
        await upload(mp4, 'video.mp4'),
        await upload(png, 'back.png'),
      ];
      const created = await create();
      expect(created.media).toEqual([]);

      const response = await setMedia(created.id, [back.id, video.id, front.id]).expect(200);

      expect(productSchema.parse(response.body).media.map((item) => item.name)).toEqual([
        'back.png',
        'video.mp4',
        'front.jpg',
      ]);
      const page = productPageSchema.parse(
        (await http().get('/api/v1/catalog/products').set('Cookie', manager).expect(200)).body,
      );
      expect(page.items[0]?.cover).toMatchObject({ id: back.id, kind: 'IMAGE' });
    });

    it('replaces the list: files left out are taken off, the rest reordered', async () => {
      const [first, second] = [await upload(jpeg, 'first.jpg'), await upload(png, 'second.png')];
      const created = await create({ mediaIds: [first.id, second.id] });
      expect(created.media.map((item) => item.name)).toEqual(['first.jpg', 'second.png']);

      const response = await setMedia(created.id, [second.id]).expect(200);

      expect(productSchema.parse(response.body).media.map((item) => item.name)).toEqual([
        'second.png',
      ]);
      // Taken off the product, the file itself stays in the library.
      expect(await context.prisma.mediaFile.count()).toBe(2);
      const entry = await context.prisma.auditLog.findFirstOrThrow({
        where: { action: 'product.media' },
      });
      expect(entry.before).toEqual({ mediaIds: [first.id, second.id] });
      expect(entry.after).toEqual({ mediaIds: [second.id] });
    });

    it('lets one file serve several products', async () => {
      const shared = await upload();
      const one = await create({ mediaIds: [shared.id] });
      const two = await create({ name: 'Other Bag', mediaIds: [shared.id] });

      expect(one.media[0]?.id).toBe(shared.id);
      expect(two.media[0]?.id).toBe(shared.id);
      const page = mediaPageSchema.parse(
        (await http().get('/api/v1/media').set('Cookie', manager).expect(200)).body,
      );
      expect(page.items[0]).toMatchObject({ productCount: 2, categoryCount: 0 });
    });

    it('refuses a file that does not exist, or the same file twice', async () => {
      const file = await upload();
      const created = await create();

      const missing = await setMedia(created.id, [file.id, '0193a8f0-0000-7000-8000-00000000dead']);
      expect(missing.status).toBe(400);
      expect(reasonOf(missing.body)).toBe('MEDIA_NOT_FOUND');
      await setMedia(created.id, [file.id, file.id]).expect(400);
      await setMedia('0193a8f0-0000-7000-8000-00000000dead', [file.id]).expect(404);

      const unknown = await http()
        .post('/api/v1/catalog/products')
        .set('Cookie', manager)
        .send(product({ mediaIds: ['0193a8f0-0000-7000-8000-00000000dead'] }));
      expect(unknown.status).toBe(400);
      expect(await context.prisma.product.count()).toBe(1);
    });

    it('will not delete a file a product shows', async () => {
      const file = await upload();
      const created = await create({ mediaIds: [file.id] });

      const refused = await http().delete(`/api/v1/media/${file.id}`).set('Cookie', manager);
      expect(refused.status).toBe(409);
      expect(reasonOf(refused.body)).toBe('MEDIA_IN_USE');
      await http().get(`/api/v1/media/${file.id}/file`).set('Cookie', manager).expect(200);

      await setMedia(created.id, []).expect(200);
      await http().delete(`/api/v1/media/${file.id}`).set('Cookie', manager).expect(204);
    });

    it('is closed to a cashier', async () => {
      const file = await upload();
      const created = await create();

      await setMedia(created.id, [file.id], await cashier()).expect(403);
    });
  });
});
