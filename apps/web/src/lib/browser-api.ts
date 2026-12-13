import { createApiClient } from '@bag-erp/api-client';

/** API client for code running in the browser: same origin, cookies included. */
export const browserApi = createApiClient();
