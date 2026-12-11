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

  const { message, details } = readResponse(exception);
  const code = CODE_BY_STATUS[statusCode] ?? (details ? 'VALIDATION_FAILED' : 'BAD_REQUEST');

  return { statusCode, code, message, ...(details ? { details } : {}), ...base };
}

function internalError(base: Pick<ApiError, 'requestId' | 'timestamp' | 'path'>): ApiError {
  return {
    statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
    code: 'INTERNAL_ERROR',
    message: 'Internal server error',
    ...base,
  };
}

function readResponse(exception: HttpException): { message: string; details?: string[] } {
  const response = exception.getResponse();
  if (typeof response === 'object' && response !== null && 'message' in response) {
    const { message } = response;
    // Validation pipes report one message per invalid field.
    if (Array.isArray(message) && message.every((item) => typeof item === 'string')) {
      return { message: 'Request validation failed', details: message };
    }
    if (typeof message === 'string') {
      return { message };
    }
  }
  return { message: exception.message };
}
