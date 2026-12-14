import { Controller, Get, HttpCode, Post } from '@nestjs/common';
import { Body, Param } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  approvalRequestListSchema,
  approvalRequestSchema,
  createSaleReturnSchema,
  createSaleSchema,
  decideApprovalSchema,
  PERMISSIONS,
  type ApprovalRequest,
  type ApprovalRequestList,
  type AuthUser,
  type CreateSaleInput,
  type CreateSaleReturnInput,
  type DecideApprovalInput,
} from '@bag-erp/shared';
import { idParam } from '../../common/http/id-param.js';
import { responseSchema } from '../../common/openapi/zod-schema.js';
import { AuthenticatedOnly, RequirePermissions } from '../auth/access.decorators.js';
import { ApprovalRequestsService } from './approval-requests.service.js';

const one = { schema: responseSchema(approvalRequestSchema) };

/**
 * Asking a manager elsewhere to approve a cart or a late return, and their
 * answer. Deciding checks the approver's permissions at the store in the
 * service; asking needs the right to sell or take returns there.
 */
@ApiTags('sales')
@Controller('approval-requests')
export class ApprovalRequestsController {
  constructor(private readonly requests: ApprovalRequestsService) {}

  @RequirePermissions(PERMISSIONS.SALE_CREATE)
  @Post('sale')
  @HttpCode(200)
  @ApiOperation({ operationId: 'requestSaleApproval', summary: 'Ask a manager to approve a cart' })
  @ApiOkResponse(one)
  requestSale(
    @CurrentUser() actor: AuthUser,
    @Body({ schema: createSaleSchema }) body: CreateSaleInput,
  ): Promise<ApprovalRequest> {
    return this.requests.requestSale(actor, body);
  }

  @RequirePermissions(PERMISSIONS.SALE_RETURN)
  @Post('return')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'requestReturnApproval',
    summary: 'Ask a manager to approve a late return',
  })
  @ApiOkResponse(one)
  requestReturn(
    @CurrentUser() actor: AuthUser,
    @Body({ schema: createSaleReturnSchema }) body: CreateSaleReturnInput,
  ): Promise<ApprovalRequest> {
    return this.requests.requestReturn(actor, body);
  }

  @AuthenticatedOnly()
  @Get('pending')
  @ApiOperation({
    operationId: 'pendingApprovals',
    summary: 'Requests waiting for this person to decide',
  })
  @ApiOkResponse({ schema: responseSchema(approvalRequestListSchema) })
  pending(@CurrentUser() actor: AuthUser): Promise<ApprovalRequestList> {
    return this.requests.pending(actor);
  }

  @AuthenticatedOnly()
  @Get(':id')
  @ApiOperation({ operationId: 'getApprovalRequest', summary: 'One approval request' })
  @ApiOkResponse(one)
  get(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
  ): Promise<ApprovalRequest> {
    return this.requests.get(actor, id);
  }

  @AuthenticatedOnly()
  @Post(':id/decide')
  @HttpCode(200)
  @ApiOperation({ operationId: 'decideApprovalRequest', summary: 'Approve or decline a request' })
  @ApiOkResponse(one)
  decide(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: decideApprovalSchema }) body: DecideApprovalInput,
  ): Promise<ApprovalRequest> {
    return this.requests.decide(actor, id, body);
  }

  @AuthenticatedOnly()
  @Post(':id/cancel')
  @HttpCode(200)
  @ApiOperation({ operationId: 'cancelApprovalRequest', summary: 'Withdraw a request' })
  @ApiOkResponse(one)
  cancel(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
  ): Promise<ApprovalRequest> {
    return this.requests.cancel(actor, id);
  }
}
