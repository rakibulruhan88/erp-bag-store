import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export const REQUEST_ID_HEADER = 'x-request-id';

const ACCEPTABLE_ID = /^[A-Za-z0-9_-]{8,64}$/;

/**
 * Gives every request an id that appears in the response header, in error
 * bodies and in logs, so one failed request can be traced end to end. An id
 * sent by a proxy is reused only if it looks like an id, never echoed blindly.
 */
export function requestId(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.header(REQUEST_ID_HEADER);
  const id = incoming && ACCEPTABLE_ID.test(incoming) ? incoming : randomUUID();
  res.setHeader(REQUEST_ID_HEADER, id);
  next();
}

export function requestIdOf(res: Response): string {
  const value = res.getHeader(REQUEST_ID_HEADER);
  return typeof value === 'string' ? value : 'unknown';
}
