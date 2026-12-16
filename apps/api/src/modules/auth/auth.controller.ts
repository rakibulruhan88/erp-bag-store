import { Body, Controller, Get, HttpCode, Patch, Post } from '@nestjs/common';
import {
  AuthenticationContext,
  CurrentSession,
  CurrentUser,
  type SessionRecord,
} from '@nestjs/authentication';
import { ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { minutes, Throttle } from '@nestjs/throttler';
import {
  authUserSchema,
  changePasswordSchema,
  preferencesSchema,
  signInResultSchema,
  signInSchema,
  type AuthUser,
  type ChangePasswordInput,
  type PreferencesInput,
  type SignInInput,
  type SignInResult,
} from '@bag-erp/shared';
import { responseSchema } from '../../common/openapi/zod-schema.js';
import { AllowPasswordChangePending, AuthenticatedOnly, PublicRoute } from './access.decorators.js';
import { AuthService } from './auth.service.js';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly authentication: AuthenticationContext,
  ) {}

  @PublicRoute()
  @Post('sign-in')
  @HttpCode(200)
  // Per IP address and per username + IP. The account itself also locks
  // after repeated wrong passwords, whichever address they come from.
  @Throttle({
    default: { limit: 30, ttl: minutes(15) },
    account: { limit: 10, ttl: minutes(15) },
  })
  @ApiOperation({ operationId: 'signIn', summary: 'Sign in with a username and password' })
  @ApiOkResponse({ schema: responseSchema(signInResultSchema) })
  signIn(@Body({ schema: signInSchema }) body: SignInInput): Promise<SignInResult> {
    return this.auth.signIn(body);
  }

  // Public so that it can never fail: signing out with no session is a no-op.
  @PublicRoute()
  @Post('sign-out')
  @HttpCode(204)
  @ApiOperation({ operationId: 'signOut', summary: 'End the session of this browser' })
  @ApiNoContentResponse()
  async signOut(): Promise<void> {
    const session = this.authentication.session as SessionRecord | null;
    await this.auth.signOut(this.authentication.user, session?.id ?? null);
  }

  @AuthenticatedOnly()
  @AllowPasswordChangePending()
  @Get('me')
  @ApiOperation({ operationId: 'getMe', summary: 'The signed-in user, with roles and permissions' })
  @ApiOkResponse({ schema: responseSchema(authUserSchema) })
  me(@CurrentUser() user: AuthUser): AuthUser {
    return user;
  }

  @AuthenticatedOnly()
  @AllowPasswordChangePending()
  @Post('password')
  @HttpCode(204)
  @Throttle({ default: { limit: 10, ttl: minutes(15) } })
  @ApiOperation({ operationId: 'changePassword', summary: 'Change your own password' })
  @ApiNoContentResponse()
  async changePassword(
    @CurrentUser() user: AuthUser,
    @CurrentSession() session: SessionRecord,
    @Body({ schema: changePasswordSchema }) body: ChangePasswordInput,
  ): Promise<void> {
    await this.auth.changePassword(user, session.id, body);
  }

  @AuthenticatedOnly()
  @AllowPasswordChangePending()
  @Patch('preferences')
  @ApiOperation({
    operationId: 'updatePreferences',
    summary: 'Change your own language, theme, light or dark, and text size',
  })
  @ApiOkResponse({ schema: responseSchema(authUserSchema) })
  updatePreferences(
    @CurrentUser() user: AuthUser,
    @Body({ schema: preferencesSchema }) body: PreferencesInput,
  ): Promise<AuthUser> {
    return this.auth.updatePreferences(user, body);
  }
}
