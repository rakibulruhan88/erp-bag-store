import { Body, Controller, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  adjustmentPageSchema,
  adjustmentQuerySchema,
  adjustmentSchema,
  decideAdjustmentSchema,
  movementPageSchema,
  movementQuerySchema,
  openingStockSchema,
  PERMISSIONS,
  productStockSchema,
  reconciliationRunListSchema,
  reconciliationSchema,
  rejectAdjustmentSchema,
  requestAdjustmentSchema,
  setReorderLevelSchema,
  stockLevelPageSchema,
  stockLevelQuerySchema,
  stockQuantitiesQuerySchema,
  stockQuantitiesSchema,
  stockValueQuerySchema,
  stockValueSchema,
  type Adjustment,
  type AdjustmentPage,
  type AdjustmentQuery,
  type AuthUser,
  type DecideAdjustmentInput,
  type MovementPage,
  type MovementQuery,
  type OpeningStockInput,
  type ProductStock,
  type Reconciliation,
  type ReconciliationRunList,
  type RejectAdjustmentInput,
  type RequestAdjustmentInput,
  type SetReorderLevelInput,
  type StockLevelPage,
  type StockLevelQuery,
  type StockQuantities,
  type StockQuantitiesQuery,
  type StockValue,
  type StockValueQuery,
} from '@bag-erp/shared';
import { idParam } from '../../common/http/id-param.js';
import { responseSchema } from '../../common/openapi/zod-schema.js';
import {
  RequireGlobalPermissions,
  RequirePermissions,
  SecondStepIfSetUp,
} from '../auth/access.decorators.js';
import { AdjustmentsService } from './adjustments.service.js';
import { InventoryService } from './inventory.service.js';
import { ReconciliationRunsService } from './reconciliation-runs.service.js';
import { StockQueryService } from './stock-query.service.js';
import { StockValueService } from './stock-value.service.js';

const adjustmentResponse = { schema: responseSchema(adjustmentSchema) };

/**
 * Stock. The decorators require the permission somewhere; each handler that
 * acts at one location checks the permission there.
 */
@ApiTags('inventory')
@Controller('inventory')
export class InventoryController {
  constructor(
    private readonly stock: StockQueryService,
    private readonly adjustments: AdjustmentsService,
    private readonly inventory: InventoryService,
    private readonly values: StockValueService,
    private readonly runChecks: ReconciliationRunsService,
  ) {}

  @RequirePermissions(PERMISSIONS.STOCK_VIEW)
  @Get('levels')
  @ApiOperation({ operationId: 'listStockLevels', summary: 'Stock of each item at every location' })
  @ApiOkResponse({ schema: responseSchema(stockLevelPageSchema) })
  levels(
    @Query({ schema: stockLevelQuerySchema }) query: StockLevelQuery,
  ): Promise<StockLevelPage> {
    return this.stock.levels(query);
  }

  /**
   * The worth of every location's stock at cost: business-wide figures, so
   * both permissions must be held everywhere, not at one store.
   */
  @RequireGlobalPermissions(PERMISSIONS.STOCK_VIEW, PERMISSIONS.COST_VIEW)
  @Get('value')
  @ApiOperation({
    operationId: 'getStockValue',
    summary: 'What stock is worth, at cost and retail',
  })
  @ApiOkResponse({ schema: responseSchema(stockValueSchema) })
  value(@Query({ schema: stockValueQuerySchema }) query: StockValueQuery): Promise<StockValue> {
    return this.values.value(query);
  }

  @RequirePermissions(PERMISSIONS.STOCK_VIEW)
  @Get('quantities')
  @ApiOperation({
    operationId: 'getStockQuantities',
    summary: 'How many of some variants are at one location',
  })
  @ApiOkResponse({ schema: responseSchema(stockQuantitiesSchema) })
  quantities(
    @Query({ schema: stockQuantitiesQuerySchema }) query: StockQuantitiesQuery,
  ): Promise<StockQuantities> {
    return this.stock.quantities(query);
  }

  @RequirePermissions(PERMISSIONS.STOCK_VIEW)
  @Get('products/:id')
  @ApiOperation({
    operationId: 'getProductStock',
    summary: "A product's stock, by variant and location",
  })
  @ApiOkResponse({ schema: responseSchema(productStockSchema) })
  product(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
  ): Promise<ProductStock> {
    return this.stock.product(actor, id);
  }

  @RequirePermissions(PERMISSIONS.STOCK_VIEW)
  @Get('movements')
  @ApiOperation({ operationId: 'listStockMovements', summary: 'The stock ledger, newest first' })
  @ApiOkResponse({ schema: responseSchema(movementPageSchema) })
  movements(
    @CurrentUser() actor: AuthUser,
    @Query({ schema: movementQuerySchema }) query: MovementQuery,
  ): Promise<MovementPage> {
    return this.stock.movements(actor, query);
  }

  @RequirePermissions(PERMISSIONS.STOCK_ADJUST)
  @Put('levels/:locationId/:variantId/reorder-level')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'setReorderLevel',
    summary: 'Set when an item counts as low on stock',
  })
  @ApiNoContentResponse()
  setReorderLevel(
    @CurrentUser() actor: AuthUser,
    @Param('locationId', { schema: idParam }) locationId: string,
    @Param('variantId', { schema: idParam }) variantId: string,
    @Body({ schema: setReorderLevelSchema }) body: SetReorderLevelInput,
  ): Promise<void> {
    return this.stock.setReorderLevel(actor, locationId, variantId, body);
  }

  @RequirePermissions(PERMISSIONS.STOCK_VIEW)
  @Get('adjustments')
  @ApiOperation({ operationId: 'listAdjustments', summary: 'Stock adjustments, newest first' })
  @ApiOkResponse({ schema: responseSchema(adjustmentPageSchema) })
  listAdjustments(
    @CurrentUser() actor: AuthUser,
    @Query({ schema: adjustmentQuerySchema }) query: AdjustmentQuery,
  ): Promise<AdjustmentPage> {
    return this.adjustments.list(actor, query);
  }

  @RequirePermissions(PERMISSIONS.STOCK_VIEW)
  @Get('adjustments/:id')
  @ApiOperation({ operationId: 'getAdjustment', summary: 'One stock adjustment' })
  @ApiOkResponse(adjustmentResponse)
  getAdjustment(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
  ): Promise<Adjustment> {
    return this.adjustments.get(actor, id);
  }

  @RequirePermissions(PERMISSIONS.STOCK_ADJUST)
  @Post('adjustments')
  @HttpCode(200)
  @ApiOperation({ operationId: 'requestAdjustment', summary: 'Ask for a stock adjustment' })
  @ApiOkResponse(adjustmentResponse)
  requestAdjustment(
    @CurrentUser() actor: AuthUser,
    @Body({ schema: requestAdjustmentSchema }) body: RequestAdjustmentInput,
  ): Promise<Adjustment> {
    return this.adjustments.request(actor, body);
  }

  @SecondStepIfSetUp()
  @RequirePermissions(PERMISSIONS.STOCK_APPROVE)
  @Post('adjustments/:id/approve')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'approveAdjustment',
    summary: 'Approve a stock adjustment; stock moves',
  })
  @ApiOkResponse(adjustmentResponse)
  approve(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: decideAdjustmentSchema }) body: DecideAdjustmentInput,
  ): Promise<Adjustment> {
    return this.adjustments.approve(actor, id, body);
  }

  @SecondStepIfSetUp()
  @RequirePermissions(PERMISSIONS.STOCK_APPROVE)
  @Post('adjustments/:id/reject')
  @HttpCode(200)
  @ApiOperation({ operationId: 'rejectAdjustment', summary: 'Reject a stock adjustment' })
  @ApiOkResponse(adjustmentResponse)
  reject(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: rejectAdjustmentSchema }) body: RejectAdjustmentInput,
  ): Promise<Adjustment> {
    return this.adjustments.reject(actor, id, body);
  }

  @SecondStepIfSetUp()
  @RequirePermissions(PERMISSIONS.STOCK_OPENING)
  @Post('opening')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'enterOpeningStock',
    summary: 'Enter the stock a location starts with',
  })
  @ApiOkResponse(adjustmentResponse)
  opening(
    @CurrentUser() actor: AuthUser,
    @Body({ schema: openingStockSchema }) body: OpeningStockInput,
  ): Promise<Adjustment> {
    return this.adjustments.opening(actor, body);
  }

  @RequirePermissions(PERMISSIONS.SYSTEM_VIEW)
  @Get('reconciliation')
  @ApiOperation({
    operationId: 'reconcileStock',
    summary: 'Check every stock level against the ledger',
  })
  @ApiOkResponse({ schema: responseSchema(reconciliationSchema) })
  reconcile(): Promise<Reconciliation> {
    return this.inventory.reconcile();
  }

  @RequirePermissions(PERMISSIONS.SYSTEM_VIEW)
  @Get('reconciliation/runs')
  @ApiOperation({
    operationId: 'listReconciliationRuns',
    summary: 'The latest kept stock checks, newest first',
  })
  @ApiOkResponse({ schema: responseSchema(reconciliationRunListSchema) })
  runs(): Promise<ReconciliationRunList> {
    return this.runChecks.latest();
  }
}
