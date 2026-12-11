import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { apiErrorSchema, healthResponseSchema } from '@bag-erp/shared';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

async function createApp(queryRaw: () => Promise<unknown>): Promise<NestExpressApplication> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService)
    .useValue({ $queryRaw: queryRaw })
    .compile();

  const app = moduleRef.createNestApplication<NestExpressApplication>();
  configureApp(app);
  await app.init();
  return app;
}

describe('GET /api/v1/health', () => {
  let app: NestExpressApplication;

  afterEach(async () => {
    await app.close();
  });

  it('answers 200 when the database responds', async () => {
    app = await createApp(() => Promise.resolve([{ '?column?': 1 }]));

    const response = await request(app.getHttpServer()).get('/api/v1/health').expect(200);

    const body = healthResponseSchema.parse(response.body);
    expect(body.status).toBe('ok');
    expect(body.database).toBe('up');
  });

  it('answers 503 when the database does not respond', async () => {
    app = await createApp(() => Promise.reject(new Error('connection refused')));

    const response = await request(app.getHttpServer()).get('/api/v1/health').expect(503);

    const body = healthResponseSchema.parse(response.body);
    expect(body.status).toBe('degraded');
    expect(body.database).toBe('down');
  });

  it('sends security headers and a request id', async () => {
    app = await createApp(() => Promise.resolve([]));

    const response = await request(app.getHttpServer()).get('/api/v1/health');

    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-powered-by']).toBeUndefined();
    expect(response.headers['x-request-id']).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
  });

  it('answers an unknown route in the standard error shape', async () => {
    app = await createApp(() => Promise.resolve([]));

    const response = await request(app.getHttpServer()).get('/api/v1/no-such-route').expect(404);

    const body = apiErrorSchema.parse(response.body);
    expect(body.code).toBe('NOT_FOUND');
    expect(body.requestId).toBe(response.headers['x-request-id']);
  });
});
