import { StandardSchemaValidationPipe, VersioningType } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { requestId } from './common/http/request-id.js';
import type { Env } from './config/env.js';

/**
 * Everything that shapes how the API answers HTTP. Shared by `main.ts`, the
 * e2e tests and the OpenAPI generator, so all three see the same application.
 */
export function configureApp(app: NestExpressApplication): void {
  const config = app.get<ConfigService<Env, true>>(ConfigService);

  // First, so the headers are on every response, error responses included.
  app.useSecurityHeaders();
  // Refuses unsafe requests (POST, PATCH, ...) that another website's page
  // makes a browser send, on every route, public ones included.
  app.enableCsrfProtection({ trustedOrigins: [config.get('WEB_ORIGIN', { infer: true })] });
  app.use(requestId);

  // Only the proxies in front of the API may report a visitor's address;
  // trusting anything else lets a visitor fake theirs to dodge rate limits.
  app.set('trust proxy', config.get('TRUST_PROXY', { infer: true }));

  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  app.enableShutdownHooks();
}
