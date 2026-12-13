import 'server-only';
import { createApiClient, type ApiClient } from '@bag-erp/api-client';
import { headers } from 'next/headers';

const API_URL = process.env.API_URL ?? 'http://127.0.0.1:4000';

/**
 * API client for server components and server actions. It calls the backend
 * directly and acts as the visitor: their session cookie goes along, and so
 * does their address, so the API's rate limits and audit trail see the real
 * person instead of this server. Code running in the browser uses
 * `browserApi` instead, through the /api proxy.
 */
export async function serverApi(): Promise<ApiClient> {
  const incoming = await headers();
  const forwarded: Record<string, string> = {};
  for (const name of ['cookie', 'x-forwarded-for', 'user-agent']) {
    const value = incoming.get(name);
    if (value) {
      forwarded[name] = value;
    }
  }
  return createApiClient({ baseUrl: API_URL, cache: 'no-store', headers: forwarded });
}
