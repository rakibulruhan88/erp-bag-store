import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  createPromotionSchema,
  PERMISSIONS,
  promotionListSchema,
  promotionSchema,
  type AuthUser,
  type CreatePromotionInput,
  type Promotion,
  type PromotionList,
} from '@bag-erp/shared';
import { idParam } from '../../common/http/id-param.js';
import { responseSchema } from '../../common/openapi/zod-schema.js';
import { RequireGlobalPermissions, RequirePermissions } from '../auth/access.decorators.js';
import { PromotionsService } from './promotions.service.js';

@ApiTags('sales')
@Controller('promotions')
export class PromotionsController {
  constructor(private readonly promotions: PromotionsService) {}

  @RequirePermissions(PERMISSIONS.CATALOG_VIEW)
  @Get()
  @ApiOperation({ operationId: 'listPromotions', summary: 'Promotions, running and past' })
  @ApiOkResponse({ schema: responseSchema(promotionListSchema) })
  list(): Promise<PromotionList> {
    return this.promotions.list();
  }

  @RequireGlobalPermissions(PERMISSIONS.PROMOTION_MANAGE)
  @Post()
  @HttpCode(200)
  @ApiOperation({ operationId: 'createPromotion', summary: 'Start a promotion' })
  @ApiOkResponse({ schema: responseSchema(promotionSchema) })
  create(
    @CurrentUser() actor: AuthUser,
    @Body({ schema: createPromotionSchema }) body: CreatePromotionInput,
  ): Promise<Promotion> {
    return this.promotions.create(actor, body);
  }

  @RequireGlobalPermissions(PERMISSIONS.PROMOTION_MANAGE)
  @Post(':id/end')
  @HttpCode(200)
  @ApiOperation({ operationId: 'endPromotion', summary: 'End a promotion now' })
  @ApiOkResponse({ schema: responseSchema(promotionSchema) })
  end(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
  ): Promise<Promotion> {
    return this.promotions.end(actor, id);
  }
}
