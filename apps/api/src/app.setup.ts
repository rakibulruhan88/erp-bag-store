import { StandardSchemaValidationPipe, VersioningType } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { requestId } from './common/http/request-id.js';

/**
 * Everything that shapes how the API answers HTTP. Shared by `main.ts`, the
 * e2e tests and the OpenAPI generator, so all three see the same application.
 */
export function configureApp(app: NestExpressApplication): void {
  // First, so the headers are on every response, error responses included.
  app.useSecurityHeaders();
  app.use(requestId);

  // The web app proxies /api to this server on the same host. Trusting only
  // loopback keeps a visitor from spoofing their address to dodge rate limits.
  app.set('trust proxy', 'loopback');

  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  app.enableShutdownHooks();
}
