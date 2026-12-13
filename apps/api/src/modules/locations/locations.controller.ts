import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { locationListSchema, PERMISSIONS, type LocationInfo } from '@bag-erp/shared';
import { responseSchema } from '../../common/openapi/zod-schema.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { RequirePermissions } from '../auth/access.decorators.js';

@ApiTags('locations')
@Controller('locations')
export class LocationsController {
  constructor(private readonly prisma: PrismaService) {}

  @RequirePermissions(PERMISSIONS.USER_VIEW)
  @Get()
  @ApiOperation({ operationId: 'listLocations', summary: 'The places the business operates from' })
  @ApiOkResponse({ schema: responseSchema(locationListSchema) })
  async list(): Promise<{ locations: LocationInfo[] }> {
    const locations = await this.prisma.location.findMany({
      where: { isActive: true },
      select: { id: true, code: true, name: true, type: true },
      orderBy: [{ type: 'asc' }, { code: 'asc' }],
    });
    return { locations };
  }
}
