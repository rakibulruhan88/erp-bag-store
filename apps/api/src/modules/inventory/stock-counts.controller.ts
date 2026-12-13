import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  PERMISSIONS,
  scanStockCountSchema,
  setCountedSchema,
  startStockCountSchema,
  stockCountLineSchema,
  stockCountPageSchema,
  stockCountQuerySchema,
  stockCountSchema,
  submitStockCountSchema,
  type AuthUser,
  type ScanStockCountInput,
  type SetCountedInput,
  type StartStockCountInput,
  type StockCount,
  type StockCountLine,
  type StockCountPage,
  type StockCountQuery,
  type SubmitStockCountInput,
} from '@bag-erp/shared';
import { idParam } from '../../common/http/id-param.js';
import { responseSchema } from '../../common/openapi/zod-schema.js';
import { RequirePermissions } from '../auth/access.decorators.js';
import { StockCountsService } from './stock-counts.service.js';

const countResponse = { schema: responseSchema(stockCountSchema) };
const lineResponse = { schema: responseSchema(stockCountLineSchema) };

/**
 * Stock counts. The decorators require the permission somewhere; the service
 * checks it at the count's location.
 */
@ApiTags('inventory')
@Controller('inventory/counts')
export class StockCountsController {
  constructor(private readonly counts: StockCountsService) {}

  @RequirePermissions(PERMISSIONS.STOCK_VIEW)
  @Get()
  @ApiOperation({ operationId: 'listStockCounts', summary: 'Stock counts, newest first' })
  @ApiOkResponse({ schema: responseSchema(stockCountPageSchema) })
  list(
    @CurrentUser() actor: AuthUser,
    @Query({ schema: stockCountQuerySchema }) query: StockCountQuery,
  ): Promise<StockCountPage> {
    return this.counts.list(actor, query);
  }

  @RequirePermissions(PERMISSIONS.STOCK_ADJUST)
  @Post()
  @HttpCode(200)
  @ApiOperation({ operationId: 'startStockCount', summary: 'Start counting a location' })
  @ApiOkResponse(countResponse)
  start(
    @CurrentUser() actor: AuthUser,
    @Body({ schema: startStockCountSchema }) body: StartStockCountInput,
  ): Promise<StockCount> {
    return this.counts.start(actor, body);
  }

  @RequirePermissions(PERMISSIONS.STOCK_VIEW)
  @Get(':id')
  @ApiOperation({ operationId: 'getStockCount', summary: 'A stock count with its lines' })
  @ApiOkResponse(countResponse)
  get(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
  ): Promise<StockCount> {
    return this.counts.get(actor, id);
  }

  @RequirePermissions(PERMISSIONS.STOCK_ADJUST)
  @Post(':id/scan')
  @HttpCode(200)
  @ApiOperation({ operationId: 'scanStockCount', summary: 'Add to what was counted of an item' })
  @ApiOkResponse(lineResponse)
  scan(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: scanStockCountSchema }) body: ScanStockCountInput,
  ): Promise<StockCountLine> {
    return this.counts.scan(actor, id, body);
  }

  @RequirePermissions(PERMISSIONS.STOCK_ADJUST)
  @Put(':id/items/:variantId')
  @ApiOperation({ operationId: 'setStockCounted', summary: 'Set what was counted of an item' })
  @ApiOkResponse(lineResponse)
  setCounted(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Param('variantId', { schema: idParam }) variantId: string,
    @Body({ schema: setCountedSchema }) body: SetCountedInput,
  ): Promise<StockCountLine> {
    return this.counts.setCounted(actor, id, variantId, body);
  }

  @RequirePermissions(PERMISSIONS.STOCK_ADJUST)
  @Delete(':id/items/:variantId')
  @HttpCode(204)
  @ApiOperation({ operationId: 'removeStockCountLine', summary: 'Take an item off a count' })
  @ApiNoContentResponse()
  remove(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Param('variantId', { schema: idParam }) variantId: string,
  ): Promise<void> {
    return this.counts.removeLine(actor, id, variantId);
  }

  @RequirePermissions(PERMISSIONS.STOCK_ADJUST)
  @Post(':id/submit')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'submitStockCount',
    summary: 'Turn the differences into an adjustment request',
  })
  @ApiOkResponse(countResponse)
  submit(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: submitStockCountSchema }) body: SubmitStockCountInput,
  ): Promise<StockCount> {
    return this.counts.submit(actor, id, body);
  }

  @RequirePermissions(PERMISSIONS.STOCK_ADJUST)
  @Post(':id/cancel')
  @HttpCode(200)
  @ApiOperation({ operationId: 'cancelStockCount', summary: 'Abandon an open count' })
  @ApiOkResponse(countResponse)
  cancel(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
  ): Promise<StockCount> {
    return this.counts.cancel(actor, id);
  }
}
