import type { ApiResponseOptions } from '@nestjs/swagger';
import { z } from 'zod';

type OpenApiSchema = Extract<ApiResponseOptions, { schema?: unknown }>['schema'];

/**
 * OpenAPI schema of a response body, from the same Zod schema the web app
 * uses to type it. Request bodies need no helper: `@Body({ schema })` is
 * picked up by the Swagger module directly.
 */
export function responseSchema(schema: z.ZodType): OpenApiSchema {
  return z.toJSONSchema(schema, { target: 'openapi-3.0', io: 'output' }) as OpenApiSchema;
}
