import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  managedRoleListSchema,
  managedRoleSchema,
  PERMISSIONS,
  saveRoleSchema,
  type AuthUser,
  type ManagedRole,
  type SaveRoleInput,
  roleDiscountLimitSchema,
  type RoleDiscountLimitInput,
} from '@bag-erp/shared';
import { idParam } from '../../common/http/id-param.js';
import { responseSchema } from '../../common/openapi/zod-schema.js';
import { RequirePermissions, SecondStepIfSetUp } from '../auth/access.decorators.js';
import { RolesService } from './roles.service.js';

const roleResponse = { schema: responseSchema(managedRoleSchema) };

@ApiTags('roles')
@Controller('roles')
export class RolesController {
  constructor(private readonly roles: RolesService) {}

  // Anyone who can see users needs the role names to read the list.
  @RequirePermissions(PERMISSIONS.USER_VIEW)
  @Get()
  @ApiOperation({ operationId: 'listRoles', summary: 'Every role and what it allows' })
  @ApiOkResponse({ schema: responseSchema(managedRoleListSchema) })
  async list(): Promise<{ roles: ManagedRole[] }> {
    return { roles: await this.roles.list() };
  }

  @SecondStepIfSetUp()
  @RequirePermissions(PERMISSIONS.ROLE_MANAGE)
  @Post()
  @HttpCode(200)
  @ApiOperation({ operationId: 'createRole', summary: 'Create a custom role' })
  @ApiOkResponse(roleResponse)
  create(
    @CurrentUser() actor: AuthUser,
    @Body({ schema: saveRoleSchema }) body: SaveRoleInput,
  ): Promise<ManagedRole> {
    return this.roles.create(actor, body);
  }

  @SecondStepIfSetUp()
  @RequirePermissions(PERMISSIONS.ROLE_MANAGE)
  @Put(':id')
  @ApiOperation({ operationId: 'updateRole', summary: 'Change a custom role' })
  @ApiOkResponse(roleResponse)
  update(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: saveRoleSchema }) body: SaveRoleInput,
  ): Promise<ManagedRole> {
    return this.roles.update(actor, id, body);
  }

  @SecondStepIfSetUp()
  @RequirePermissions(PERMISSIONS.ROLE_MANAGE)
  @Put(':id/discount-limit')
  @ApiOperation({
    operationId: 'setRoleDiscountLimit',
    summary: "Change how much discount a role's holders may give",
  })
  @ApiOkResponse(roleResponse)
  setDiscountLimit(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: roleDiscountLimitSchema }) body: RoleDiscountLimitInput,
  ): Promise<ManagedRole> {
    return this.roles.setDiscountLimit(actor, id, body);
  }

  @SecondStepIfSetUp()
  @RequirePermissions(PERMISSIONS.ROLE_MANAGE)
  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ operationId: 'deleteRole', summary: 'Delete a custom role nobody holds' })
  @ApiNoContentResponse()
  remove(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
  ): Promise<void> {
    return this.roles.remove(actor, id);
  }
}
