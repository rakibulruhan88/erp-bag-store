import { HttpException, HttpStatus } from '@nestjs/common';
import type { ApiError, ErrorCode } from '@bag-erp/shared';

const CODE_BY_STATUS: Partial<Record<number, ErrorCode>> = {
  [HttpStatus.UNAUTHORIZED]: 'UNAUTHENTICATED',
  [HttpStatus.FORBIDDEN]: 'FORBIDDEN',
  [HttpStatus.NOT_FOUND]: 'NOT_FOUND',
  [HttpStatus.CONFLICT]: 'CONFLICT',
  [HttpStatus.TOO_MANY_REQUESTS]: 'RATE_LIMITED',
  [HttpStatus.SERVICE_UNAVAILABLE]: 'SERVICE_UNAVAILABLE',
};

interface Context {
  path: string;
  requestId: string;
  now?: Date;
}

/**
 * Turns anything thrown while handling a request into the one error shape the
 * API returns. Details of unexpected errors never leave the server: the
 * client gets a generic message and the request id to quote.
 */
export function toApiError(exception: unknown, context: Context): ApiError {
  const base = {
    requestId: context.requestId,
    timestamp: (context.now ?? new Date()).toISOString(),
    path: context.path,
  };

  if (!(exception instanceof HttpException)) {
    return internalError(base);
  }

  const statusCode = exception.getStatus();
  if (statusCode >= 500 && statusCode !== HttpStatus.SERVICE_UNAVAILABLE) {
    return internalError(base);
  }

  const { message, details, reason } = readResponse(exception);
  const code = CODE_BY_STATUS[statusCode] ?? (details ? 'VALIDATION_FAILED' : 'BAD_REQUEST');

  return {
    statusCode,
    code,
    message,
    ...(reason ? { reason } : {}),
    ...(details ? { details } : {}),
    ...base,
  };
}

function internalError(base: Pick<ApiError, 'requestId' | 'timestamp' | 'path'>): ApiError {
  return {
    statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
    code: 'INTERNAL_ERROR',
    message: 'Internal server error',
    ...base,
  };
}

interface ReadResponse {
  message: string;
  details?: string[];
  reason?: string;
}

function readResponse(exception: HttpException): ReadResponse {
  const response = exception.getResponse();
  if (typeof response === 'object' && response !== null && 'message' in response) {
    const { message } = response;
    const reason = reasonOf(response);
    // Validation pipes report one message per invalid field.
    if (Array.isArray(message) && message.every((item) => typeof item === 'string')) {
      return { message: 'Request validation failed', details: message };
    }
    if (typeof message === 'string') {
      const details =
        'details' in response &&
        Array.isArray(response.details) &&
        response.details.every((item) => typeof item === 'string')
          ? (response.details as string[])
          : undefined;
      return { message, ...(reason ? { reason } : {}), ...(details ? { details } : {}) };
    }
  }
  return { message: exception.message };
}

/**
 * Our own `reason`, or the `errorCode` @nestjs/authentication puts on its
 * refusals (`mfa_required`, ...), in the same upper-case form.
 */
function reasonOf(response: object): string | undefined {
  if ('reason' in response && typeof response.reason === 'string') {
    return response.reason;
  }
  if ('errorCode' in response && typeof response.errorCode === 'string') {
    return response.errorCode.toUpperCase();
  }
  return undefined;
}
