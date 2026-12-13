import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  createSupplierPaymentSchema,
  createSupplierSchema,
  goodsReceiptPageSchema,
  goodsReceiptQuerySchema,
  goodsReceiptSchema,
  paginationQuerySchema,
  PERMISSIONS,
  purchaseOrderPageSchema,
  purchaseOrderQuerySchema,
  purchaseOrderSchema,
  receiveGoodsSchema,
  savePurchaseOrderSchema,
  supplierPageSchema,
  supplierPaymentPageSchema,
  supplierPaymentQuerySchema,
  supplierPaymentSchema,
  supplierQuerySchema,
  supplierSchema,
  supplierStatementSchema,
  updateSupplierSchema,
  voidSchema,
  type AuthUser,
  type CreateSupplierInput,
  type CreateSupplierPaymentInput,
  type GoodsReceipt,
  type GoodsReceiptPage,
  type GoodsReceiptQuery,
  type PaginationQuery,
  type PurchaseOrder,
  type PurchaseOrderPage,
  type PurchaseOrderQuery,
  type ReceiveGoodsInput,
  type SavePurchaseOrderInput,
  type Supplier,
  type SupplierPage,
  type SupplierPayment,
  type SupplierPaymentPage,
  type SupplierPaymentQuery,
  type SupplierQuery,
  type SupplierStatement,
  type UpdateSupplierInput,
  type VoidInput,
} from '@bag-erp/shared';
import { rejection } from '../../common/errors/reject.js';
import { idParam } from '../../common/http/id-param.js';
import { responseSchema } from '../../common/openapi/zod-schema.js';
import {
  RequireGlobalPermissions,
  RequirePermissions,
  SecondStepIfSetUp,
} from '../auth/access.decorators.js';
import { GoodsReceiptsService } from './goods-receipts.service.js';
import { PurchaseOrdersService } from './purchase-orders.service.js';
import { seesPurchaseMoney } from './purchasing-scope.js';
import { SupplierPaymentsService } from './supplier-payments.service.js';
import { SuppliersService } from './suppliers.service.js';

const assertSeesMoney = (actor: AuthUser) => {
  if (!seesPurchaseMoney(actor)) {
    throw rejection(HttpStatus.FORBIDDEN, 'PERMISSION_DENIED', 'What is owed is not shown to you');
  }
};

/** Suppliers belong to the whole business; changing them needs the right everywhere. */
@ApiTags('purchasing')
@Controller('suppliers')
export class SuppliersController {
  constructor(private readonly suppliers: SuppliersService) {}

  @RequirePermissions(PERMISSIONS.PURCHASE_VIEW)
  @Get()
  @ApiOperation({ operationId: 'listSuppliers', summary: 'Suppliers, with what is owed to each' })
  @ApiOkResponse({ schema: responseSchema(supplierPageSchema) })
  list(
    @CurrentUser() actor: AuthUser,
    @Query({ schema: supplierQuerySchema }) query: SupplierQuery,
  ): Promise<SupplierPage> {
    return this.suppliers.list(actor, query);
  }

  @RequireGlobalPermissions(PERMISSIONS.PURCHASE_ORDER)
  @Post()
  @HttpCode(200)
  @ApiOperation({ operationId: 'createSupplier', summary: 'Add a supplier' })
  @ApiOkResponse({ schema: responseSchema(supplierSchema) })
  create(
    @CurrentUser() actor: AuthUser,
    @Body({ schema: createSupplierSchema }) body: CreateSupplierInput,
  ): Promise<Supplier> {
    return this.suppliers.create(actor, body);
  }

  @RequirePermissions(PERMISSIONS.PURCHASE_VIEW)
  @Get(':id')
  @ApiOperation({ operationId: 'getSupplier', summary: 'A supplier' })
  @ApiOkResponse({ schema: responseSchema(supplierSchema) })
  get(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
  ): Promise<Supplier> {
    return this.suppliers.get(actor, id);
  }

  @RequireGlobalPermissions(PERMISSIONS.PURCHASE_ORDER)
  @Put(':id')
  @ApiOperation({ operationId: 'updateSupplier', summary: "Change a supplier's details" })
  @ApiOkResponse({ schema: responseSchema(supplierSchema) })
  update(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: updateSupplierSchema }) body: UpdateSupplierInput,
  ): Promise<Supplier> {
    return this.suppliers.update(actor, id, body);
  }

  @RequirePermissions(PERMISSIONS.PURCHASE_VIEW)
  @Get(':id/statement')
  @ApiOperation({
    operationId: 'getSupplierStatement',
    summary: "A supplier's ledger, newest first",
  })
  @ApiOkResponse({ schema: responseSchema(supplierStatementSchema) })
  statement(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Query({ schema: paginationQuerySchema }) query: PaginationQuery,
  ): Promise<SupplierStatement> {
    assertSeesMoney(actor);
    return this.suppliers.statement(id, query);
  }
}

@ApiTags('purchasing')
@Controller('supplier-payments')
export class SupplierPaymentsController {
  constructor(private readonly payments: SupplierPaymentsService) {}

  @RequirePermissions(PERMISSIONS.PURCHASE_VIEW)
  @Get()
  @ApiOperation({ operationId: 'listSupplierPayments', summary: 'Payments to suppliers' })
  @ApiOkResponse({ schema: responseSchema(supplierPaymentPageSchema) })
  list(
    @CurrentUser() actor: AuthUser,
    @Query({ schema: supplierPaymentQuerySchema }) query: SupplierPaymentQuery,
  ): Promise<SupplierPaymentPage> {
    assertSeesMoney(actor);
    return this.payments.list(query);
  }

  @SecondStepIfSetUp()
  // Suppliers and what they are owed belong to the whole business.
  @RequireGlobalPermissions(PERMISSIONS.SUPPLIER_PAY)
  @Post()
  @HttpCode(200)
  @ApiOperation({ operationId: 'paySupplier', summary: 'Record a payment to a supplier' })
  @ApiOkResponse({ schema: responseSchema(supplierPaymentSchema) })
  create(
    @CurrentUser() actor: AuthUser,
    @Body({ schema: createSupplierPaymentSchema }) body: CreateSupplierPaymentInput,
  ): Promise<SupplierPayment> {
    return this.payments.create(actor, body);
  }

  @RequirePermissions(PERMISSIONS.PURCHASE_VIEW)
  @Get(':id')
  @ApiOperation({ operationId: 'getSupplierPayment', summary: 'A payment to a supplier' })
  @ApiOkResponse({ schema: responseSchema(supplierPaymentSchema) })
  get(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
  ): Promise<SupplierPayment> {
    assertSeesMoney(actor);
    return this.payments.get(id);
  }

  @SecondStepIfSetUp()
  // Suppliers and what they are owed belong to the whole business.
  @RequireGlobalPermissions(PERMISSIONS.SUPPLIER_PAY)
  @Post(':id/void')
  @HttpCode(200)
  @ApiOperation({ operationId: 'voidSupplierPayment', summary: 'Void a payment, with a reason' })
  @ApiOkResponse({ schema: responseSchema(supplierPaymentSchema) })
  void(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: voidSchema }) body: VoidInput,
  ): Promise<SupplierPayment> {
    return this.payments.void(actor, id, body);
  }
}

/** Orders and receipts belong to a location; the services check the permission there. */
@ApiTags('purchasing')
@Controller('purchase-orders')
export class PurchaseOrdersController {
  constructor(private readonly orders: PurchaseOrdersService) {}

  @RequirePermissions(PERMISSIONS.PURCHASE_VIEW)
  @Get()
  @ApiOperation({ operationId: 'listPurchaseOrders', summary: 'Purchase orders, newest first' })
  @ApiOkResponse({ schema: responseSchema(purchaseOrderPageSchema) })
  list(
    @CurrentUser() actor: AuthUser,
    @Query({ schema: purchaseOrderQuerySchema }) query: PurchaseOrderQuery,
  ): Promise<PurchaseOrderPage> {
    return this.orders.list(actor, query);
  }

  @RequirePermissions(PERMISSIONS.PURCHASE_ORDER)
  @Post()
  @HttpCode(200)
  @ApiOperation({ operationId: 'createPurchaseOrder', summary: 'Draft or place a purchase order' })
  @ApiOkResponse({ schema: responseSchema(purchaseOrderSchema) })
  create(
    @CurrentUser() actor: AuthUser,
    @Body({ schema: savePurchaseOrderSchema }) body: SavePurchaseOrderInput,
  ): Promise<PurchaseOrder> {
    return this.orders.create(actor, body);
  }

  @RequirePermissions(PERMISSIONS.PURCHASE_VIEW)
  @Get(':id')
  @ApiOperation({ operationId: 'getPurchaseOrder', summary: 'A purchase order with its lines' })
  @ApiOkResponse({ schema: responseSchema(purchaseOrderSchema) })
  get(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
  ): Promise<PurchaseOrder> {
    return this.orders.get(actor, id);
  }

  @RequirePermissions(PERMISSIONS.PURCHASE_ORDER)
  @Put(':id')
  @ApiOperation({ operationId: 'updatePurchaseOrder', summary: 'Change a draft order' })
  @ApiOkResponse({ schema: responseSchema(purchaseOrderSchema) })
  update(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: savePurchaseOrderSchema }) body: SavePurchaseOrderInput,
  ): Promise<PurchaseOrder> {
    return this.orders.update(actor, id, body);
  }

  @RequirePermissions(PERMISSIONS.PURCHASE_ORDER)
  @Post(':id/place')
  @HttpCode(200)
  @ApiOperation({ operationId: 'placePurchaseOrder', summary: 'Place a draft order' })
  @ApiOkResponse({ schema: responseSchema(purchaseOrderSchema) })
  place(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
  ): Promise<PurchaseOrder> {
    return this.orders.place(actor, id);
  }

  @RequirePermissions(PERMISSIONS.PURCHASE_ORDER)
  @Post(':id/close')
  @HttpCode(200)
  @ApiOperation({ operationId: 'closePurchaseOrder', summary: 'Close a partly received order' })
  @ApiOkResponse({ schema: responseSchema(purchaseOrderSchema) })
  close(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
  ): Promise<PurchaseOrder> {
    return this.orders.close(actor, id);
  }

  @RequirePermissions(PERMISSIONS.PURCHASE_ORDER)
  @Post(':id/cancel')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'cancelPurchaseOrder',
    summary: 'Cancel an order nothing arrived on',
  })
  @ApiOkResponse({ schema: responseSchema(purchaseOrderSchema) })
  cancel(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
  ): Promise<PurchaseOrder> {
    return this.orders.cancel(actor, id);
  }
}

@ApiTags('purchasing')
@Controller('goods-receipts')
export class GoodsReceiptsController {
  constructor(private readonly receipts: GoodsReceiptsService) {}

  @RequirePermissions(PERMISSIONS.PURCHASE_VIEW)
  @Get()
  @ApiOperation({ operationId: 'listGoodsReceipts', summary: 'Goods received, newest first' })
  @ApiOkResponse({ schema: responseSchema(goodsReceiptPageSchema) })
  list(
    @CurrentUser() actor: AuthUser,
    @Query({ schema: goodsReceiptQuerySchema }) query: GoodsReceiptQuery,
  ): Promise<GoodsReceiptPage> {
    return this.receipts.list(actor, query);
  }

  @RequirePermissions(PERMISSIONS.PURCHASE_RECEIVE)
  @Post()
  @HttpCode(200)
  @ApiOperation({ operationId: 'receiveGoods', summary: 'Receive goods and their bill' })
  @ApiOkResponse({ schema: responseSchema(goodsReceiptSchema) })
  receive(
    @CurrentUser() actor: AuthUser,
    @Body({ schema: receiveGoodsSchema }) body: ReceiveGoodsInput,
  ): Promise<GoodsReceipt> {
    return this.receipts.receive(actor, body);
  }

  @RequirePermissions(PERMISSIONS.PURCHASE_VIEW)
  @Get(':id')
  @ApiOperation({ operationId: 'getGoodsReceipt', summary: 'A goods receipt with its lines' })
  @ApiOkResponse({ schema: responseSchema(goodsReceiptSchema) })
  get(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
  ): Promise<GoodsReceipt> {
    return this.receipts.get(actor, id);
  }

  @SecondStepIfSetUp()
  @RequirePermissions(PERMISSIONS.PURCHASE_VOID)
  @Post(':id/void')
  @HttpCode(200)
  @ApiOperation({ operationId: 'voidGoodsReceipt', summary: 'Take goods and their bill back' })
  @ApiOkResponse({ schema: responseSchema(goodsReceiptSchema) })
  void(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: voidSchema }) body: VoidInput,
  ): Promise<GoodsReceipt> {
    return this.receipts.void(actor, id, body);
  }
}
