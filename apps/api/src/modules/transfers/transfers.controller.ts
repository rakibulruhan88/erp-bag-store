import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  dataTransferPageSchema,
  dataTransferQuerySchema,
  PERMISSIONS,
  type DataTransferPage,
  type DataTransferQuery,
} from '@bag-erp/shared';
import { responseSchema } from '../../common/openapi/zod-schema.js';
import { RequireGlobalPermissions } from '../auth/access.decorators.js';
import { TransfersService } from './transfers.service.js';

@ApiTags('transfers')
@Controller('transfers')
export class TransfersController {
  constructor(private readonly transfers: TransfersService) {}

  @RequireGlobalPermissions(PERMISSIONS.CATALOG_MANAGE)
  @Get()
  @ApiOperation({ operationId: 'listTransfers', summary: 'Spreadsheets imported and exported' })
  @ApiOkResponse({ schema: responseSchema(dataTransferPageSchema) })
  list(
    @Query({ schema: dataTransferQuerySchema }) query: DataTransferQuery,
  ): Promise<DataTransferPage> {
    return this.transfers.list(query);
  }
}
