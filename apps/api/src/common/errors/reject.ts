import { HttpException, type HttpStatus } from '@nestjs/common';

/**
 * An HTTP error with a machine-readable `reason` the web app translates.
 * `message` is English and for developers; end users never see it.
 */
export function rejection(
  status: HttpStatus,
  reason: string,
  message: string,
  /** Plain facts the web app may show as they are, such as the SKUs that ran short. */
  details?: string[],
): HttpException {
  return new HttpException({ message, reason, ...(details ? { details } : {}) }, status);
}
