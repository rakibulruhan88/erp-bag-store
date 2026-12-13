import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { type HealthResponse, healthResponseSchema } from '@bag-erp/shared';
import type { Response } from 'express';
import { PublicRoute } from '../auth/access.decorators.js';
import { responseSchema } from '../../common/openapi/zod-schema.js';
import { HealthService } from './health.service.js';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(private readonly health: HealthService) {}

  // Open to uptime monitors and the load balancer: it reveals nothing private.
  @PublicRoute()
  @Get()
  @SkipThrottle({ default: true, account: true })
  @ApiOperation({
    operationId: 'getHealth',
    summary: 'Is the API up and can it reach the database?',
  })
  @ApiOkResponse({ schema: responseSchema(healthResponseSchema) })
  @ApiServiceUnavailableResponse({ schema: responseSchema(healthResponseSchema) })
  async check(@Res({ passthrough: true }) response: Response): Promise<HealthResponse> {
    const result = await this.health.check();
    // A load balancer or uptime monitor reads the status code, not the body.
    if (result.status !== 'ok') {
      response.status(HttpStatus.SERVICE_UNAVAILABLE);
    }
    return result;
  }
}
