import { Body, Controller, Get, HttpCode, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  createUserSchema,
  managedUserPageSchema,
  managedUserSchema,
  PERMISSIONS,
  setUserRolesSchema,
  temporaryPasswordSchema,
  updateUserSchema,
  userListQuerySchema,
  type AuthUser,
  type CreateUserInput,
  type ManagedUser,
  type ManagedUserPage,
  type SetUserRolesInput,
  type TemporaryPassword,
  type UpdateUserInput,
  type UserListQuery,
} from '@bag-erp/shared';
import { idParam } from '../../common/http/id-param.js';
import { responseSchema } from '../../common/openapi/zod-schema.js';
import { RequirePermissions, SecondStepIfSetUp } from '../auth/access.decorators.js';
import { UsersService } from './users.service.js';

const userResponse = { schema: responseSchema(managedUserSchema) };
const passwordResponse = { schema: responseSchema(temporaryPasswordSchema) };

/**
 * User administration. Every route that changes something also demands a
 * session that passed two-step sign-in: a stolen password alone must never be
 * enough to create an account or hand out a role.
 */
@ApiTags('users')
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @RequirePermissions(PERMISSIONS.USER_VIEW)
  @Get()
  @ApiOperation({ operationId: 'listUsers', summary: 'Users you are allowed to see' })
  @ApiOkResponse({ schema: responseSchema(managedUserPageSchema) })
  list(
    @CurrentUser() actor: AuthUser,
    @Query({ schema: userListQuerySchema }) query: UserListQuery,
  ): Promise<ManagedUserPage> {
    return this.users.list(actor, query);
  }

  @RequirePermissions(PERMISSIONS.USER_VIEW)
  @Get(':id')
  @ApiOperation({ operationId: 'getUser', summary: 'One user' })
  @ApiOkResponse(userResponse)
  get(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
  ): Promise<ManagedUser> {
    return this.users.get(actor, id);
  }

  @SecondStepIfSetUp()
  @RequirePermissions(PERMISSIONS.USER_MANAGE)
  @Post()
  @ApiOperation({ operationId: 'createUser', summary: 'Create a user with a one-time password' })
  @ApiOkResponse(passwordResponse)
  @HttpCode(200)
  create(
    @CurrentUser() actor: AuthUser,
    @Body({ schema: createUserSchema }) body: CreateUserInput,
  ): Promise<TemporaryPassword> {
    return this.users.create(actor, body);
  }

  @SecondStepIfSetUp()
  @RequirePermissions(PERMISSIONS.USER_MANAGE)
  @Patch(':id')
  @ApiOperation({ operationId: 'updateUser', summary: "Change a user's name, phone or language" })
  @ApiOkResponse(userResponse)
  update(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: updateUserSchema }) body: UpdateUserInput,
  ): Promise<ManagedUser> {
    return this.users.update(actor, id, body);
  }

  @SecondStepIfSetUp()
  @RequirePermissions(PERMISSIONS.USER_MANAGE)
  @Put(':id/roles')
  @ApiOperation({ operationId: 'setUserRoles', summary: "Replace a user's roles" })
  @ApiOkResponse(userResponse)
  setRoles(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: setUserRolesSchema }) body: SetUserRolesInput,
  ): Promise<ManagedUser> {
    return this.users.setRoles(actor, id, body.roles);
  }

  @SecondStepIfSetUp()
  @RequirePermissions(PERMISSIONS.USER_MANAGE)
  @Post(':id/deactivate')
  @HttpCode(200)
  @ApiOperation({ operationId: 'deactivateUser', summary: 'Stop a user from signing in' })
  @ApiOkResponse(userResponse)
  deactivate(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
  ): Promise<ManagedUser> {
    return this.users.setActive(actor, id, false);
  }

  @SecondStepIfSetUp()
  @RequirePermissions(PERMISSIONS.USER_MANAGE)
  @Post(':id/activate')
  @HttpCode(200)
  @ApiOperation({ operationId: 'activateUser', summary: 'Let a deactivated user sign in again' })
  @ApiOkResponse(userResponse)
  activate(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
  ): Promise<ManagedUser> {
    return this.users.setActive(actor, id, true);
  }

  @SecondStepIfSetUp()
  @RequirePermissions(PERMISSIONS.USER_MANAGE)
  @Post(':id/reset-password')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'resetUserPassword',
    summary: 'Give a user a new one-time password',
  })
  @ApiOkResponse(passwordResponse)
  resetPassword(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
  ): Promise<TemporaryPassword> {
    return this.users.resetPassword(actor, id);
  }

  @SecondStepIfSetUp()
  @RequirePermissions(PERMISSIONS.USER_MANAGE)
  @Post(':id/reset-mfa')
  @HttpCode(200)
  @ApiOperation({ operationId: 'resetUserMfa', summary: "Remove a user's two-step sign-in" })
  @ApiOkResponse(userResponse)
  resetMfa(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
  ): Promise<ManagedUser> {
    return this.users.resetMfa(actor, id);
  }

  @SecondStepIfSetUp()
  @RequirePermissions(PERMISSIONS.USER_MANAGE)
  @Post(':id/unlock')
  @HttpCode(200)
  @ApiOperation({ operationId: 'unlockUser', summary: 'Lift the lock after wrong passwords' })
  @ApiOkResponse(userResponse)
  unlock(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
  ): Promise<ManagedUser> {
    return this.users.unlock(actor, id);
  }

  @SecondStepIfSetUp()
  @RequirePermissions(PERMISSIONS.SESSION_MANAGE)
  @Post(':id/revoke-sessions')
  @HttpCode(204)
  @ApiOperation({ operationId: 'revokeUserSessions', summary: 'Sign a user out everywhere' })
  @ApiNoContentResponse()
  revokeSessions(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
  ): Promise<void> {
    return this.users.revokeSessions(actor, id);
  }
}
