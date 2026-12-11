import createClient, { type Client, type ClientOptions } from 'openapi-fetch';
import type { paths } from './schema.js';

export type { components, operations, paths } from './schema.js';

export type ApiClient = Client<paths>;

/**
 * Typed client of the API, generated from its OpenAPI document. The web app
 * and, later, the mobile app both call the backend through this, so a changed
 * route or field is a compile error instead of a runtime surprise.
 *
 * In the browser pass no `baseUrl`: requests go to the same origin, which
 * proxies `/api` to the backend. On a server pass the backend's address.
 */
export function createApiClient(options: ClientOptions = {}): ApiClient {
  return createClient<paths>({ credentials: 'include', ...options });
}
