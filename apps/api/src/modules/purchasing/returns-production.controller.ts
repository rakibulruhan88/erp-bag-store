import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  StreamableFile,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiOkResponse, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import {
  createProductionReceiptSchema,
  createPurchaseReturnSchema,
  PERMISSIONS,
  productionReceiptPageSchema,
  productionReceiptQuerySchema,
  productionReceiptSchema,
  purchaseReturnPageSchema,
  purchaseReturnQuerySchema,
  purchaseReturnSchema,
  restockListSchema,
  restockQuerySchema,
  voidSchema,
  type AuthUser,
  type CreateProductionReceiptInput,
  type CreatePurchaseReturnInput,
  type ProductionReceipt,
  type ProductionReceiptPage,
  type ProductionReceiptQuery,
  type PurchaseReturn,
  type PurchaseReturnPage,
  type PurchaseReturnQuery,
  type RestockList,
  type RestockQuery,
  type VoidInput,
} from '@bag-erp/shared';
import { idParam } from '../../common/http/id-param.js';
import { responseSchema } from '../../common/openapi/zod-schema.js';
import { XLSX_TYPE } from '../../common/spreadsheet/write-sheet.js';
import { RequirePermissions, SecondStepIfSetUp } from '../auth/access.decorators.js';
import { ProductionReceiptsService } from './production-receipts.service.js';
import { PurchaseReturnsService } from './purchase-returns.service.js';
import { RestockService } from './restock.service.js';

/** Each service checks the permission at the document's location. */
@ApiTags('purchasing')
@Controller('purchase-returns')
export class PurchaseReturnsController {
  constructor(private readonly returns: PurchaseReturnsService) {}

  @RequirePermissions(PERMISSIONS.PURCHASE_VIEW)
  @Get()
  @ApiOperation({ operationId: 'listPurchaseReturns', summary: 'Goods returned to suppliers' })
  @ApiOkResponse({ schema: responseSchema(purchaseReturnPageSchema) })
  list(
    @CurrentUser() actor: AuthUser,
    @Query({ schema: purchaseReturnQuerySchema }) query: PurchaseReturnQuery,
  ): Promise<PurchaseReturnPage> {
    return this.returns.list(actor, query);
  }

  @RequirePermissions(PERMISSIONS.PURCHASE_RECEIVE)
  @Post()
  @HttpCode(200)
  @ApiOperation({ operationId: 'returnToSupplier', summary: 'Send goods back to a supplier' })
  @ApiOkResponse({ schema: responseSchema(purchaseReturnSchema) })
  create(
    @CurrentUser() actor: AuthUser,
    @Body({ schema: createPurchaseReturnSchema }) body: CreatePurchaseReturnInput,
  ): Promise<PurchaseReturn> {
    return this.returns.create(actor, body);
  }

  @RequirePermissions(PERMISSIONS.PURCHASE_VIEW)
  @Get(':id')
  @ApiOperation({ operationId: 'getPurchaseReturn', summary: 'A return to a supplier' })
  @ApiOkResponse({ schema: responseSchema(purchaseReturnSchema) })
  get(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
  ): Promise<PurchaseReturn> {
    return this.returns.get(actor, id);
  }

  @SecondStepIfSetUp()
  @RequirePermissions(PERMISSIONS.PURCHASE_VOID)
  @Post(':id/void')
  @HttpCode(200)
  @ApiOperation({ operationId: 'voidPurchaseReturn', summary: 'Take a return back, with a reason' })
  @ApiOkResponse({ schema: responseSchema(purchaseReturnSchema) })
  void(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: voidSchema }) body: VoidInput,
  ): Promise<PurchaseReturn> {
    return this.returns.void(actor, id, body);
  }
}

@ApiTags('purchasing')
@Controller('production-receipts')
export class ProductionReceiptsController {
  constructor(private readonly productions: ProductionReceiptsService) {}

  @RequirePermissions(PERMISSIONS.STOCK_VIEW)
  @Get()
  @ApiOperation({ operationId: 'listProductionReceipts', summary: 'Finished goods put into stock' })
  @ApiOkResponse({ schema: responseSchema(productionReceiptPageSchema) })
  list(
    @CurrentUser() actor: AuthUser,
    @Query({ schema: productionReceiptQuerySchema }) query: ProductionReceiptQuery,
  ): Promise<ProductionReceiptPage> {
    return this.productions.list(actor, query);
  }

  @RequirePermissions(PERMISSIONS.PRODUCTION_RECEIVE)
  @Post()
  @HttpCode(200)
  @ApiOperation({ operationId: 'receiveProduction', summary: 'Put finished bags into stock' })
  @ApiOkResponse({ schema: responseSchema(productionReceiptSchema) })
  create(
    @CurrentUser() actor: AuthUser,
    @Body({ schema: createProductionReceiptSchema }) body: CreateProductionReceiptInput,
  ): Promise<ProductionReceipt> {
    return this.productions.create(actor, body);
  }

  @RequirePermissions(PERMISSIONS.STOCK_VIEW)
  @Get(':id')
  @ApiOperation({ operationId: 'getProductionReceipt', summary: 'A production receipt' })
  @ApiOkResponse({ schema: responseSchema(productionReceiptSchema) })
  get(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
  ): Promise<ProductionReceipt> {
    return this.productions.get(actor, id);
  }

  @SecondStepIfSetUp()
  @RequirePermissions(PERMISSIONS.STOCK_APPROVE)
  @Post(':id/void')
  @HttpCode(200)
  @ApiOperation({ operationId: 'voidProductionReceipt', summary: 'Take finished goods back out' })
  @ApiOkResponse({ schema: responseSchema(productionReceiptSchema) })
  void(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: voidSchema }) body: VoidInput,
  ): Promise<ProductionReceipt> {
    return this.productions.void(actor, id, body);
  }
}

@ApiTags('purchasing')
@Controller('restock')
export class RestockController {
  constructor(private readonly restock: RestockService) {}

  @RequirePermissions(PERMISSIONS.STOCK_VIEW, PERMISSIONS.PURCHASE_VIEW)
  @Get()
  @ApiOperation({ operationId: 'listRestock', summary: 'What a place should buy' })
  @ApiOkResponse({ schema: responseSchema(restockListSchema) })
  list(
    @CurrentUser() actor: AuthUser,
    @Query({ schema: restockQuerySchema }) query: RestockQuery,
  ): Promise<RestockList> {
    return this.restock.list(actor, query);
  }

  @RequirePermissions(PERMISSIONS.STOCK_VIEW, PERMISSIONS.PURCHASE_VIEW)
  @Get('export')
  @ApiOperation({ operationId: 'exportRestock', summary: 'What a place should buy, as a sheet' })
  @ApiProduces(XLSX_TYPE)
  @ApiOkResponse({ description: 'An Excel workbook.' })
  async export(
    @CurrentUser() actor: AuthUser,
    @Query({ schema: restockQuerySchema }) query: RestockQuery,
  ): Promise<StreamableFile> {
    const { file, fileName } = await this.restock.sheet(actor, query);
    return new StreamableFile(file, {
      type: XLSX_TYPE,
      disposition: `attachment; filename="${fileName}"`,
    });
  }
}
