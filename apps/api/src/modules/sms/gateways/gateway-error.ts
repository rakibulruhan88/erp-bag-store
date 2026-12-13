/** A gateway refused or could not be reached. `status` 401 means the key is wrong. */
export class GatewayError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
    readonly body: unknown,
  ) {
    super(message);
    this.name = 'GatewayError';
  }

  /** A bad key, sender ID or number will not succeed on a retry; a network or server fault may. */
  get retryable(): boolean {
    if (this.status === null) {
      return true;
    }
    return this.status === 408 || this.status === 429 || this.status >= 500;
  }
}

export interface SendResult {
  messageId: string | null;
  raw: unknown;
}

export interface Balance {
  amount: number | null;
  currency: string | null;
  raw: unknown;
}

export type DeliveryState = 'delivered' | 'failed' | 'pending';

export const TIMEOUT_MS = 15_000;

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A gateway's id or status as text; anything that is not a plain value counts as missing. */
export function scalar(value: unknown): string | null {
  return typeof value === 'string' || typeof value === 'number' ? String(value) : null;
}

/** Breadth-first search for the first scalar under any of the given keys. */
export function findValue(body: unknown, keys: string[]): string | null {
  const queue: unknown[] = [body];
  let guard = 0;
  while (queue.length > 0 && guard++ < 200) {
    const node = queue.shift();
    if (Array.isArray(node)) {
      queue.push(...node);
      continue;
    }
    if (!isRecord(node)) {
      continue;
    }
    for (const key of keys) {
      const value = node[key];
      if (typeof value === 'string' || typeof value === 'number') {
        return String(value);
      }
    }
    queue.push(...Object.values(node));
  }
  return null;
}

export function parseBody(text: string): unknown {
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return text;
  }
}

export function truncateJson(value: unknown, max = 2000): string {
  const text = typeof value === 'string' ? value : (JSON.stringify(value) ?? '');
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/** 01712345678 → 8801712345678 */
export const msisdn = (phone: string): string => `88${phone}`;
