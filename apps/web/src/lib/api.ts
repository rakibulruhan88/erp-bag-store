import 'server-only';
import { createApiClient } from '@bag-erp/api-client';

/**
 * API client for server components and server actions. It calls the backend
 * directly; code running in the browser uses the same client with no
 * `baseUrl`, through the /api proxy.
 */
export const serverApi = createApiClient({
  baseUrl: process.env.API_URL ?? 'http://127.0.0.1:4000',
  cache: 'no-store',
});
