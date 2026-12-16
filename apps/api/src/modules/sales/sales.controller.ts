import { Body, Controller, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { minutes, Throttle } from '@nestjs/throttler';
import { CurrentUser } from '@nestjs/authentication';
import { ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  daySummaryQuerySchema,
  daySummarySchema,
  type DaySummary,
  type DaySummaryQuery,
  approvalPinStatusSchema,
  setApprovalPinSchema,
  type ApprovalPinStatus,
  type SetApprovalPinInput,
  cashMovementInputSchema,
  closeShiftSchema,
  createSaleSchema,
  locationsWithPermission,
  openShiftSchema,
  hasPermission,
  PERMISSIONS,
  posContextQuerySchema,
  posContextSchema,
  salePageSchema,
  saleQuerySchema,
  saleSchema,
  shiftSchema,
  type AuthUser,
  type CashMovementInput,
  type CloseShiftInput,
  type CreateSaleInput,
  type OpenShiftInput,
  type PosContext,
  type PosContextQuery,
  type Sale,
  type SalePage,
  type SaleQuery,
  type Shift,
  createSaleReturnSchema,
  saleReturnQuerySchema,
  saleReturnSchema,
  voidSaleSchema,
  type CreateSaleReturnInput,
  type SaleReturn,
  type SaleReturnQuery,
  type VoidSaleInput,
  SELLING_LOCATION_TYPES,
} from '@bag-erp/shared';
import { idParam } from '../../common/http/id-param.js';
import { responseSchema } from '../../common/openapi/zod-schema.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuthenticatedOnly, RequirePermissions } from '../auth/access.decorators.js';
import { PromotionsService } from '../promotions/promotions.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { ApprovalsService } from './approvals.service.js';
import { DaySummaryService } from './day-summary.service.js';
import { discountLimitAt } from './discount-limits.js';
import { SaleReturnsService } from './sale-returns.service.js';
import { SalesService } from './sales.service.js';
import { ShiftsService } from './shifts.service.js';

/** Each service checks the permission at the sale's or shift's own store. */
@ApiTags('sales')
@Controller()
export class SalesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sales: SalesService,
    private readonly shifts: ShiftsService,
    private readonly settings: SettingsService,
    private readonly approvals: ApprovalsService,
    private readonly returns: SaleReturnsService,
    private readonly days: DaySummaryService,
    private readonly promotions: PromotionsService,
  ) {}

  @RequirePermissions(PERMISSIONS.SALE_VIEW)
  @Get('sales/day')
  @ApiOperation({
    operationId: 'getDaySummary',
    summary: 'One day at your stores: sales, payments and every drawer',
  })
  @ApiOkResponse({ schema: responseSchema(daySummarySchema) })
  day(
    @CurrentUser() actor: AuthUser,
    @Query({ schema: daySummaryQuerySchema }) query: DaySummaryQuery,
  ): Promise<DaySummary> {
    return this.days.summary(actor, query);
  }

  @AuthenticatedOnly()
  @Get('me/approval-pin')
  @ApiOperation({ operationId: 'getApprovalPin', summary: 'Whether you have an approval PIN' })
  @ApiOkResponse({ schema: responseSchema(approvalPinStatusSchema) })
  async approvalPin(@CurrentUser() actor: AuthUser): Promise<ApprovalPinStatus> {
    return { isSet: await this.approvals.isSet(actor) };
  }

  /** The PIN a manager types at a counter to approve beyond the cashier's limit. */
  @AuthenticatedOnly()
  @Put('me/approval-pin')
  @HttpCode(204)
  @Throttle({ default: { limit: 10, ttl: minutes(15) } })
  @ApiOperation({ operationId: 'setApprovalPin', summary: 'Set your approval PIN' })
  @ApiNoContentResponse()
  setApprovalPin(
    @CurrentUser() actor: AuthUser,
    @Body({ schema: setApprovalPinSchema }) body: SetApprovalPinInput,
  ): Promise<void> {
    return this.approvals.setPin(actor, body);
  }

  @RequirePermissions(PERMISSIONS.SALE_CREATE)
  @Get('pos/context')
  @ApiOperation({
    operationId: 'getPosContext',
    summary: 'What the counter screen needs: stores, shift, discount limit, receipt text',
  })
  @ApiOkResponse({ schema: responseSchema(posContextSchema) })
  async context(
    @CurrentUser() actor: AuthUser,
    @Query({ schema: posContextQuerySchema }) query: PosContextQuery,
  ): Promise<PosContext> {
    const places = locationsWithPermission(actor, PERMISSIONS.SALE_CREATE);
    const stores = await this.prisma.location.findMany({
      where: {
        type: { in: [...SELLING_LOCATION_TYPES] },
        isActive: true,
        ...(places === 'all' ? {} : { id: { in: places } }),
      },
      select: { id: true, code: true, name: true },
      orderBy: { code: 'asc' },
    });
    const shift = await this.shifts.current(actor);
    // An open shift decides the store; otherwise the one asked for, or the first.
    const store =
      (shift && stores.find((place) => place.id === shift.location.id)) ??
      stores.find((place) => place.id === query.locationId) ??
      stores[0] ??
      null;
    const [business, sales, discount, promotions] = await Promise.all([
      this.settings.businessProfileAt(store?.id),
      this.settings.salesSettings(),
      store
        ? discountLimitAt(this.prisma, actor, store.id)
        : Promise.resolve({ allowed: false, percent: null, amount: null }),
      store ? this.promotions.activeAt(store.id) : Promise.resolve([]),
    ]);
    return {
      stores,
      store,
      shift,
      discount,
      promotions,
      business,
      receiptFooter: sales.receiptFooter,
      customers: {
        find: hasPermission(actor, PERMISSIONS.CUSTOMER_VIEW),
        add: hasPermission(actor, PERMISSIONS.CUSTOMER_MANAGE),
        credit: store ? hasPermission(actor, PERMISSIONS.CREDIT_GIVE, store.id) : false,
        overLimit: store ? hasPermission(actor, PERMISSIONS.CREDIT_OVER_LIMIT, store.id) : false,
      },
      priceOverride: store
        ? hasPermission(actor, PERMISSIONS.SALE_PRICE_OVERRIDE, store.id)
        : false,
    };
  }

  @RequirePermissions(PERMISSIONS.SALE_CREATE)
  @Post('shifts')
  @HttpCode(200)
  @ApiOperation({ operationId: 'openShift', summary: 'Open a shift with the cash counted in' })
  @ApiOkResponse({ schema: responseSchema(shiftSchema) })
  open(
    @CurrentUser() actor: AuthUser,
    @Body({ schema: openShiftSchema }) body: OpenShiftInput,
  ): Promise<Shift> {
    return this.shifts.open(actor, body);
  }

  @RequirePermissions(PERMISSIONS.SALE_VIEW)
  @Get('shifts/:id')
  @ApiOperation({ operationId: 'getShift', summary: 'A shift' })
  @ApiOkResponse({ schema: responseSchema(shiftSchema) })
  shift(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
  ): Promise<Shift> {
    return this.shifts.get(actor, id);
  }

  @RequirePermissions(PERMISSIONS.SALE_CREATE)
  @Post('shifts/:id/cash')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'moveShiftCash',
    summary: 'Put cash into or take it out of the drawer',
  })
  @ApiOkResponse({ schema: responseSchema(shiftSchema) })
  moveCash(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: cashMovementInputSchema }) body: CashMovementInput,
  ): Promise<Shift> {
    return this.shifts.moveCash(actor, id, body);
  }

  @RequirePermissions(PERMISSIONS.SALE_CREATE)
  @Post('shifts/:id/close')
  @HttpCode(200)
  @ApiOperation({ operationId: 'closeShift', summary: 'Close a shift with the cash counted out' })
  @ApiOkResponse({ schema: responseSchema(shiftSchema) })
  close(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: closeShiftSchema }) body: CloseShiftInput,
  ): Promise<Shift> {
    return this.shifts.close(actor, id, body);
  }

  @RequirePermissions(PERMISSIONS.SALE_CREATE)
  @Post('sales')
  @HttpCode(200)
  @ApiOperation({ operationId: 'createSale', summary: 'Record a sale at the counter' })
  @ApiOkResponse({ schema: responseSchema(saleSchema) })
  create(
    @CurrentUser() actor: AuthUser,
    @Body({ schema: createSaleSchema }) body: CreateSaleInput,
  ): Promise<Sale> {
    return this.sales.create(actor, body);
  }

  @RequirePermissions(PERMISSIONS.SALE_VIEW)
  @Get('sales')
  @ApiOperation({ operationId: 'listSales', summary: 'Sales at your stores' })
  @ApiOkResponse({ schema: responseSchema(salePageSchema) })
  list(
    @CurrentUser() actor: AuthUser,
    @Query({ schema: saleQuerySchema }) query: SaleQuery,
  ): Promise<SalePage> {
    return this.sales.list(actor, query);
  }

  /** The seller reads their own sale back (to print it); others need `sale.view` at its store. */
  @RequirePermissions(PERMISSIONS.SALE_VIEW)
  @Get('sales/:id')
  @ApiOperation({ operationId: 'getSale', summary: 'A sale' })
  @ApiOkResponse({ schema: responseSchema(saleSchema) })
  get(@CurrentUser() actor: AuthUser, @Param('id', { schema: idParam }) id: string): Promise<Sale> {
    return this.sales.get(actor, id);
  }

  /** Who may void, and whether a manager's PIN is needed, is decided at the sale's store. */
  @RequirePermissions(PERMISSIONS.SALE_VIEW)
  @Post('sales/:id/void')
  @HttpCode(200)
  @Throttle({ default: { limit: 30, ttl: minutes(1) } })
  @ApiOperation({ operationId: 'voidSale', summary: 'Void a sale made by mistake' })
  @ApiOkResponse({ schema: responseSchema(saleSchema) })
  voidSale(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: voidSaleSchema }) body: VoidSaleInput,
  ): Promise<Sale> {
    return this.sales.void(actor, id, body);
  }

  @RequirePermissions(PERMISSIONS.SALE_RETURN)
  @Post('sale-returns')
  @HttpCode(200)
  @Throttle({ default: { limit: 30, ttl: minutes(1) } })
  @ApiOperation({ operationId: 'createSaleReturn', summary: 'Take goods back from a sale' })
  @ApiOkResponse({ schema: responseSchema(saleReturnSchema) })
  createReturn(
    @CurrentUser() actor: AuthUser,
    @Body({ schema: createSaleReturnSchema }) body: CreateSaleReturnInput,
  ): Promise<SaleReturn> {
    return this.returns.create(actor, body);
  }

  /**
   * An exchange slip, found by its number at the counter that takes it.
   * Throttled: numbers run in order, so this must not be walked through.
   */
  @Throttle({ default: { limit: 20, ttl: minutes(1) } })
  @RequirePermissions(PERMISSIONS.SALE_CREATE)
  @Get('sale-returns/slip')
  @ApiOperation({ operationId: 'findExchangeSlip', summary: 'An exchange slip by its number' })
  @ApiOkResponse({ schema: responseSchema(saleReturnSchema) })
  findSlip(
    @CurrentUser() actor: AuthUser,
    @Query({ schema: saleReturnQuerySchema }) query: SaleReturnQuery,
  ): Promise<SaleReturn> {
    return this.returns.findSlip(actor, query.number);
  }

  @AuthenticatedOnly()
  @Get('sale-returns/:id')
  @ApiOperation({ operationId: 'getSaleReturn', summary: 'A return' })
  @ApiOkResponse({ schema: responseSchema(saleReturnSchema) })
  getReturn(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
  ): Promise<SaleReturn> {
    return this.returns.get(actor, id);
  }
}
