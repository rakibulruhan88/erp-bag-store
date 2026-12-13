import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import type { Env } from './config/env.js';
import { mountOpenApiDocs } from './openapi/openapi.js';

async function bootstrap(): Promise<void> {
  // Stopping closes every open connection (kept-alive proxy sockets, live
  // notice streams); otherwise one idle socket keeps the old process alive
  // and a restart or deploy waits for it.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    forceCloseConnections: true,
  });
  configureApp(app);

  const config = app.get<ConfigService<Env, true>>(ConfigService);
  if (config.get('NODE_ENV', { infer: true }) !== 'production') {
    mountOpenApiDocs(app);
  }

  const host = config.get('API_HOST', { infer: true });
  const port = config.get('API_PORT', { infer: true });
  await app.listen(port, host);
  new Logger('Bootstrap').log(`API listening on http://${host}:${port}/api/v1`);
}

await bootstrap();
