import {
  apiErrorSchema,
  brandingViewSchema,
  mediaFileSchema,
  PERMISSIONS,
  publicBrandingSchema,
  type MediaFile,
} from '@bag-erp/shared';
import sharp from 'sharp';
import request from 'supertest';
import { signIn, signInWithMfa } from './support/actors.js';
import { createTestApp, createUser, resetDatabase, type TestApp } from './support/app.js';

const { CATALOG_MANAGE, CATALOG_VIEW, SETTINGS_MANAGE } = PERMISSIONS;

/** Collects a response body as bytes, whatever its content type. */
const asBytes = (response: request.Response, done: (error: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = [];
  response.on('data', (chunk: Buffer) => chunks.push(chunk));
  response.on('end', () => done(null, Buffer.concat(chunks)));
};

describe('Branding: the business’s name, logo and icon', () => {
  let context: TestApp;
  const http = () => request(context.app.getHttpServer());
  const reasonOf = (body: unknown) => apiErrorSchema.parse(body).reason;
  let owner: string;
  let png: Buffer;

  async function upload(bytes: Buffer, filename: string): Promise<MediaFile> {
    const response = await http()
      .post('/api/v1/media')
      .set('Cookie', owner)
      .attach('file', bytes, { filename, contentType: 'application/octet-stream' })
      .expect(200);
    return mediaFileSchema.parse(response.body);
  }

  beforeAll(async () => {
    context = await createTestApp();
    png = await sharp({
      create: { width: 64, height: 64, channels: 3, background: { r: 20, g: 40, b: 60 } },
    })
      .png()
      .toBuffer();
  });

  beforeEach(async () => {
    await resetDatabase(context.prisma);
    await createUser(context.prisma, {
      username: 'boss',
      permissions: [SETTINGS_MANAGE, CATALOG_VIEW, CATALOG_MANAGE],
    });
    owner = await signInWithMfa(context.app, 'boss');
  });

  afterAll(async () => {
    await context.app.close();
  });

  it('shows the name and no pictures to anyone, before signing in', async () => {
    await http()
      .put('/api/v1/settings/business')
      .set('Cookie', owner)
      .send({ name: 'Alifa Leather', phone: '', address: '' })
      .expect(200);

    const response = await http().get('/api/v1/branding').expect(200);
    expect(publicBrandingSchema.parse(response.body)).toEqual({
      name: 'Alifa Leather',
      logoId: null,
      iconId: null,
    });
    await http().get('/api/v1/branding/logo').expect(404);
    await http().get('/api/v1/branding/icon').expect(404);
  });

  it('serves the chosen logo and icon without a session, and audits the change', async () => {
    const logo = await upload(png, 'logo.png');
    const icon = await upload(png, 'icon.png');

    const saved = await http()
      .put('/api/v1/settings/branding')
      .set('Cookie', owner)
      .send({ logoId: logo.id, iconId: icon.id })
      .expect(200);
    const view = brandingViewSchema.parse(saved.body);
    expect(view.logo?.id).toBe(logo.id);
    expect(view.icon?.id).toBe(icon.id);

    const publicView = publicBrandingSchema.parse((await http().get('/api/v1/branding')).body);
    expect(publicView).toMatchObject({ logoId: logo.id, iconId: icon.id });

    const picture = await http()
      .get('/api/v1/branding/logo')
      .buffer(true)
      .parse(asBytes)
      .expect(200);
    expect(picture.headers['content-type']).toBe('image/png');
    expect(picture.headers['cache-control']).toContain('public');
    expect(Buffer.compare(picture.body as Buffer, png)).toBe(0);
    await http().get('/api/v1/branding/icon').expect(200);

    const audit = await context.prisma.auditLog.findFirst({
      where: { action: 'settings.branding' },
    });
    expect(audit?.after).toEqual({ logoId: logo.id, iconId: icon.id });
  });

  it('never serves any other file through the public routes', async () => {
    const other = await upload(png, 'private.png');
    await http().get('/api/v1/branding/logo').expect(404);
    // The private file is still only behind the session.
    await http().get(`/api/v1/media/${other.id}/file`).expect(401);
  });

  it('refuses a picture that does not exist', async () => {
    const response = await http()
      .put('/api/v1/settings/branding')
      .set('Cookie', owner)
      .send({ logoId: '00000000-0000-4000-8000-000000000000', iconId: null })
      .expect(400);
    expect(reasonOf(response.body)).toBe('MEDIA_NOT_FOUND');
  });

  it('is changed only by someone who may manage settings', async () => {
    await createUser(context.prisma, { username: 'clerk', permissions: [CATALOG_VIEW] });
    const clerk = await signIn(context.app, 'clerk');
    await http().get('/api/v1/settings/branding').set('Cookie', clerk).expect(403);
    await http()
      .put('/api/v1/settings/branding')
      .set('Cookie', clerk)
      .send({ logoId: null, iconId: null })
      .expect(403);
  });

  it('keeps the logo from being deleted from the media library', async () => {
    const logo = await upload(png, 'logo.png');
    await http()
      .put('/api/v1/settings/branding')
      .set('Cookie', owner)
      .send({ logoId: logo.id, iconId: null })
      .expect(200);

    const refused = await http()
      .delete(`/api/v1/media/${logo.id}`)
      .set('Cookie', owner)
      .expect(409);
    expect(reasonOf(refused.body)).toBe('MEDIA_IN_USE');

    await http()
      .put('/api/v1/settings/branding')
      .set('Cookie', owner)
      .send({ logoId: null, iconId: null })
      .expect(200);
    await http().delete(`/api/v1/media/${logo.id}`).set('Cookie', owner).expect(204);
  });
});
