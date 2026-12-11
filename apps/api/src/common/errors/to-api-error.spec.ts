import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  InternalServerErrorException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { apiErrorSchema } from '@bag-erp/shared';
import { toApiError } from './to-api-error.js';

const context = {
  path: '/api/v1/products',
  requestId: 'req-12345678',
  now: new Date('2026-12-12T06:00:00.000Z'),
};

describe('toApiError', () => {
  it('reports each invalid field of a validation failure', () => {
    const error = toApiError(
      new BadRequestException(['name: Too small', 'price: Invalid input']),
      context,
    );

    expect(error).toEqual({
      statusCode: 400,
      code: 'VALIDATION_FAILED',
      message: 'Request validation failed',
      details: ['name: Too small', 'price: Invalid input'],
      requestId: 'req-12345678',
      timestamp: '2026-12-12T06:00:00.000Z',
      path: '/api/v1/products',
    });
  });

  it('keeps the message of a plain bad request', () => {
    const error = toApiError(new BadRequestException('Stock is not enough'), context);

    expect(error.code).toBe('BAD_REQUEST');
    expect(error.message).toBe('Stock is not enough');
    expect(error.details).toBeUndefined();
  });

  it.each([
    [new ForbiddenException(), 403, 'FORBIDDEN'],
    [new NotFoundException(), 404, 'NOT_FOUND'],
    [new ConflictException(), 409, 'CONFLICT'],
    [new ServiceUnavailableException(), 503, 'SERVICE_UNAVAILABLE'],
  ])('maps %o to its status and code', (exception, statusCode, code) => {
    expect(toApiError(exception, context)).toMatchObject({ statusCode, code });
  });

  it('hides the details of an unexpected error', () => {
    const error = toApiError(new Error('connect ECONNREFUSED 10.0.0.5:5432'), context);

    expect(error.statusCode).toBe(500);
    expect(error.code).toBe('INTERNAL_ERROR');
    expect(error.message).toBe('Internal server error');
  });

  it('hides the message of a deliberately thrown 500', () => {
    const error = toApiError(new InternalServerErrorException('secret detail'), context);

    expect(error.message).toBe('Internal server error');
  });

  it('always produces the shape the web app parses', () => {
    for (const exception of [new NotFoundException(), new Error('boom'), 'a string', null]) {
      expect(apiErrorSchema.safeParse(toApiError(exception, context)).success).toBe(true);
    }
  });
});
