import { normalizeUsername } from '@bag-erp/shared';

/**
 * The username a request body names, normalised, or `''`. The rate limiter
 * runs before validation, so the body is checked here rather than trusted.
 */
export function accountOf(request: { body?: unknown }): string {
  const body = request.body;
  if (typeof body !== 'object' || body === null || !('username' in body)) {
    return '';
  }
  const { username } = body;
  return typeof username === 'string' ? normalizeUsername(username).slice(0, 64) : '';
}
