import { writeFileSync } from 'node:fs';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { AppModule } from '../app.module.js';
import { configureApp } from '../app.setup.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { buildOpenApiDocument } from './openapi.js';

/**
 * Writes apps/api/openapi.json, the input of packages/api-client. Run with
 * `pnpm openapi` after changing a route or a schema. The database is not
 * needed: the document is built from route metadata alone.
 */
process.env.DATABASE_URL ??= 'postgresql://unused:unused@127.0.0.1:5432/unused';
process.env.MFA_ENCRYPTION_KEY ??= 'unused-unused-unused-unused-unused-unused';
process.env.DATA_ENCRYPTION_KEY ??= 'unused-unused-unused-unused-unused-unused';

const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
  .overrideProvider(PrismaService)
  .useValue({})
  .compile();

const app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
configureApp(app);
await app.init();

const target = new URL('../../openapi.json', import.meta.url);
writeFileSync(target, `${JSON.stringify(buildOpenApiDocument(app), null, 2)}\n`);
await app.close();

process.stdout.write(`Wrote ${target.pathname}\n`);
