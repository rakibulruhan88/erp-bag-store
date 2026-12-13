import { Body, Controller, Get, HttpCode, Param, Post, Query, Sse } from '@nestjs/common';
import type { MessageEvent } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiExcludeEndpoint, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  cancelTransferSchema,
  createStockTransferSchema,
  dispatchTransferSchema,
  PERMISSIONS,
  receiveTransferSchema,
  resolveTransferSchema,
  stockTransferPageSchema,
  stockTransferQuerySchema,
  stockTransferSchema,
  transferActionCountSchema,
  type AuthUser,
  type CancelTransferInput,
  type CreateStockTransferInput,
  type DispatchTransferInput,
  type ReceiveTransferInput,
  type ResolveTransferInput,
  type StockTransfer,
  type StockTransferPage,
  type StockTransferQuery,
  type TransferActionCount,
} from '@bag-erp/shared';
import { interval, map, merge, startWith, takeUntil, timer, type Observable } from 'rxjs';
import { idParam } from '../../common/http/id-param.js';
import { responseSchema } from '../../common/openapi/zod-schema.js';
import { RequirePermissions, SecondStepIfSetUp } from '../auth/access.decorators.js';
import { StockTransfersService } from './stock-transfers.service.js';
import { TransferEventsService } from './transfer-events.service.js';

/** How long one notice stream stays open; the browser reconnects, signing in again. */
const STREAM_LIFETIME_MS = 5 * 60_000;
/** Keeps proxies from closing a quiet stream. */
const HEARTBEAT_MS = 25_000;

/** The service checks each permission at the transfer's own places. */
@ApiTags('stock')
@Controller('stock-transfers')
export class StockTransfersController {
  constructor(
    private readonly transfers: StockTransfersService,
    private readonly events: TransferEventsService,
  ) {}

  @RequirePermissions(PERMISSIONS.TRANSFER_VIEW)
  @Get()
  @ApiOperation({ operationId: 'listStockTransfers', summary: 'Transfers to or from your places' })
  @ApiOkResponse({ schema: responseSchema(stockTransferPageSchema) })
  list(
    @CurrentUser() actor: AuthUser,
    @Query({ schema: stockTransferQuerySchema }) query: StockTransferQuery,
  ): Promise<StockTransferPage> {
    return this.transfers.list(actor, query);
  }

  @RequirePermissions(PERMISSIONS.TRANSFER_VIEW)
  @Get('action-count')
  @ApiOperation({
    operationId: 'countTransfersForMe',
    summary: 'How many transfers wait on the signed-in user',
  })
  @ApiOkResponse({ schema: responseSchema(transferActionCountSchema) })
  actionCount(@CurrentUser() actor: AuthUser): Promise<TransferActionCount> {
    return this.transfers.actionCount(actor);
  }

  /**
   * A server-sent event stream of changes to transfers this user must act on.
   * Closes after a few minutes; the browser's EventSource reconnects, which
   * checks the session again.
   */
  @RequirePermissions(PERMISSIONS.TRANSFER_VIEW)
  @Sse('events')
  @ApiExcludeEndpoint()
  stream(@CurrentUser() actor: AuthUser): Observable<MessageEvent> {
    const notices = this.events
      .for(actor)
      .pipe(map((event): MessageEvent => ({ type: 'transfer', data: event })));
    const heartbeat = interval(HEARTBEAT_MS).pipe(
      map((): MessageEvent => ({ type: 'ping', data: '' })),
    );
    return merge(notices, heartbeat).pipe(
      startWith<MessageEvent>({ type: 'ready', data: '', retry: 2000 }),
      takeUntil(merge(timer(STREAM_LIFETIME_MS), this.events.shuttingDown)),
    );
  }

  @RequirePermissions(PERMISSIONS.TRANSFER_VIEW)
  @Get(':id')
  @ApiOperation({ operationId: 'getStockTransfer', summary: 'A transfer' })
  @ApiOkResponse({ schema: responseSchema(stockTransferSchema) })
  get(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
  ): Promise<StockTransfer> {
    return this.transfers.get(actor, id);
  }

  @RequirePermissions(PERMISSIONS.TRANSFER_REQUEST)
  @Post()
  @HttpCode(200)
  @ApiOperation({ operationId: 'requestStockTransfer', summary: 'Ask for goods to move' })
  @ApiOkResponse({ schema: responseSchema(stockTransferSchema) })
  create(
    @CurrentUser() actor: AuthUser,
    @Body({ schema: createStockTransferSchema }) body: CreateStockTransferInput,
  ): Promise<StockTransfer> {
    return this.transfers.create(actor, body);
  }

  @SecondStepIfSetUp()
  @RequirePermissions(PERMISSIONS.TRANSFER_APPROVE)
  @Post(':id/approve')
  @HttpCode(200)
  @ApiOperation({ operationId: 'approveStockTransfer', summary: 'Approve a standard transfer' })
  @ApiOkResponse({ schema: responseSchema(stockTransferSchema) })
  approve(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
  ): Promise<StockTransfer> {
    return this.transfers.approve(actor, id);
  }

  @RequirePermissions(PERMISSIONS.TRANSFER_SEND)
  @Post(':id/dispatch')
  @HttpCode(200)
  @ApiOperation({ operationId: 'dispatchStockTransfer', summary: 'Hand the goods over' })
  @ApiOkResponse({ schema: responseSchema(stockTransferSchema) })
  dispatch(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: dispatchTransferSchema }) body: DispatchTransferInput,
  ): Promise<StockTransfer> {
    return this.transfers.dispatch(actor, id, body);
  }

  @RequirePermissions(PERMISSIONS.TRANSFER_RECEIVE)
  @Post(':id/receive')
  @HttpCode(200)
  @ApiOperation({ operationId: 'receiveStockTransfer', summary: 'Count the goods in' })
  @ApiOkResponse({ schema: responseSchema(stockTransferSchema) })
  receive(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: receiveTransferSchema }) body: ReceiveTransferInput,
  ): Promise<StockTransfer> {
    return this.transfers.receive(actor, id, body);
  }

  @RequirePermissions(PERMISSIONS.TRANSFER_VIEW)
  @Post(':id/cancel')
  @HttpCode(200)
  @ApiOperation({ operationId: 'cancelStockTransfer', summary: 'Cancel or decline, with a reason' })
  @ApiOkResponse({ schema: responseSchema(stockTransferSchema) })
  cancel(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: cancelTransferSchema }) body: CancelTransferInput,
  ): Promise<StockTransfer> {
    return this.transfers.cancel(actor, id, body);
  }

  @SecondStepIfSetUp()
  @RequirePermissions(PERMISSIONS.STOCK_APPROVE)
  @Post(':id/resolve')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'resolveTransferDiscrepancy',
    summary: 'Say what became of goods sent but not received',
  })
  @ApiOkResponse({ schema: responseSchema(stockTransferSchema) })
  resolve(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: resolveTransferSchema }) body: ResolveTransferInput,
  ): Promise<StockTransfer> {
    return this.transfers.resolve(actor, id, body);
  }
}
