import { z } from 'zod';

/**
 * Machine-readable error codes. The web app translates these; it never shows
 * the English `message` from the API to an end user.
 */
export const ERROR_CODES = [
  'BAD_REQUEST',
  'VALIDATION_FAILED',
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'RATE_LIMITED',
  'SERVICE_UNAVAILABLE',
  'INTERNAL_ERROR',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

/** Every non-2xx response from the API has this body. */
export const apiErrorSchema = z.object({
  statusCode: z.number().int(),
  code: z.enum(ERROR_CODES),
  message: z.string(),
  /**
   * A finer, machine-readable cause the web app can translate, such as
   * `INVALID_CREDENTIALS` or `PASSWORD_CHANGE_REQUIRED`.
   */
  reason: z.string().optional(),
  /** One entry per invalid field, e.g. `email: Invalid email address`. */
  details: z.array(z.string()).optional(),
  requestId: z.string(),
  timestamp: z.string(),
  path: z.string(),
});

export type ApiError = z.infer<typeof apiErrorSchema>;
