import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, type OpenAPIObject, SwaggerModule } from '@nestjs/swagger';
import { APP_VERSION } from '../config/version.js';

export function buildOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('Bag Store ERP API')
    .setDescription('Backend of the web app and, later, the mobile app.')
    .setVersion(APP_VERSION)
    .build();
  return SwaggerModule.createDocument(app, config);
}

/** Interactive docs at /api/docs. Never mounted in production. */
export function mountOpenApiDocs(app: INestApplication): void {
  SwaggerModule.setup('api/docs', app, () => buildOpenApiDocument(app), {
    jsonDocumentUrl: 'api/docs/json',
  });
}
