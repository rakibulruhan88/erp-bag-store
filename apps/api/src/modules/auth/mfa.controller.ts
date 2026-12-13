import { Body, Controller, Get, HttpCode, HttpStatus, Post } from '@nestjs/common';
import {
  CurrentSession,
  CurrentUser,
  MfaService,
  SessionService,
  SignInService,
  type SessionRecord,
} from '@nestjs/authentication';
import { ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { minutes, Throttle } from '@nestjs/throttler';
import {
  mfaCodeSchema,
  mfaEnrollmentSchema,
  mfaStatusSchema,
  mfaVerifySchema,
  recoveryCodesSchema,
  signInResultSchema,
  type AuthUser,
  type MfaCodeInput,
  type MfaEnrollment,
  type MfaStatus,
  type MfaVerifyInput,
  type RecoveryCodes,
  type SignInResult,
} from '@bag-erp/shared';
import { rejection } from '../../common/errors/reject.js';
import { responseSchema } from '../../common/openapi/zod-schema.js';
import { AccessService } from './access.service.js';
import { AuthenticatedOnly, PublicRoute, SecondStepIfSetUp } from './access.decorators.js';

const invalidCode = () =>
  rejection(HttpStatus.UNAUTHORIZED, 'MFA_CODE_INVALID', 'The code is not valid');

/**
 * Two-factor sign-in with an authenticator app. The checking, the lockout
 * after wrong codes and the one-use rule all live in @nestjs/authentication;
 * this controller only decides who may call what.
 */
@ApiTags('auth')
@Controller('auth/mfa')
export class MfaController {
  constructor(
    private readonly mfa: MfaService,
    private readonly signInService: SignInService,
    private readonly sessions: SessionService,
    private readonly access: AccessService,
  ) {}

  @AuthenticatedOnly()
  @Get()
  @ApiOperation({ operationId: 'getMfaStatus', summary: 'Your two-factor sign-in status' })
  @ApiOkResponse({ schema: responseSchema(mfaStatusSchema) })
  async status(@CurrentUser() user: AuthUser): Promise<MfaStatus> {
    return {
      required: user.mfa.required,
      enrolled: user.mfa.enrolled,
      recoveryCodesLeft: user.mfa.enrolled ? await this.mfa.remainingRecoveryCodes(user.id) : 0,
    };
  }

  // Answers 409 once an authenticator is confirmed: replacing one needs /replace.
  @AuthenticatedOnly()
  @Post('enroll')
  @HttpCode(200)
  @ApiOperation({ operationId: 'enrollMfa', summary: 'Start setting up an authenticator app' })
  @ApiOkResponse({ schema: responseSchema(mfaEnrollmentSchema) })
  enroll(@CurrentUser() user: AuthUser): Promise<MfaEnrollment> {
    return this.mfa.enroll(user.id, user.username);
  }

  // A new phone. The current authenticator keeps working until /confirm gets a
  // code from the new one, and a stolen password alone cannot swap it.
  @SecondStepIfSetUp()
  @AuthenticatedOnly()
  @Post('replace')
  @HttpCode(200)
  @ApiOperation({ operationId: 'replaceMfa', summary: 'Move two-factor sign-in to a new phone' })
  @ApiOkResponse({ schema: responseSchema(mfaEnrollmentSchema) })
  replace(@CurrentUser() user: AuthUser): Promise<MfaEnrollment> {
    return this.mfa.enroll(user.id, user.username, { replace: true });
  }

  // The first code proves the app works and that this browser has it. The
  // recovery codes in the answer are shown this once and never again.
  @AuthenticatedOnly()
  @Post('confirm')
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: minutes(15) } })
  @ApiOperation({ operationId: 'confirmMfa', summary: 'Finish setting up the authenticator app' })
  @ApiOkResponse({ schema: responseSchema(recoveryCodesSchema) })
  async confirm(
    @CurrentUser() user: AuthUser,
    @Body({ schema: mfaCodeSchema }) body: MfaCodeInput,
  ): Promise<RecoveryCodes> {
    if (!(await this.signInService.confirmMfa(user.id, body.code))) {
      throw invalidCode();
    }
    return { recoveryCodes: await this.mfa.generateRecoveryCodes(user.id) };
  }

  // The second step of signing in. A session waiting for its code counts as
  // signed in nowhere, so the route is public: the package reads the cookie.
  @PublicRoute()
  @Post('verify')
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: minutes(15) } })
  @ApiOperation({ operationId: 'verifyMfa', summary: 'Finish signing in with a code' })
  @ApiOkResponse({ schema: responseSchema(signInResultSchema) })
  async verify(@Body({ schema: mfaVerifySchema }) body: MfaVerifyInput): Promise<SignInResult> {
    const issued = await this.signInService.completeMfa(body);
    const user = issued && (await this.access.findActiveUser(issued.session.userId, true));
    if (!user) {
      throw invalidCode();
    }
    return { status: 'signed_in', user };
  }

  // Old codes stop working. A fresh code is asked for: a session left open on
  // a shared computer is not enough to take the recovery codes.
  @SecondStepIfSetUp()
  @AuthenticatedOnly()
  @Post('recovery-codes')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: minutes(15) } })
  @ApiOperation({ operationId: 'regenerateRecoveryCodes', summary: 'Make new recovery codes' })
  @ApiOkResponse({ schema: responseSchema(recoveryCodesSchema) })
  async regenerateRecoveryCodes(
    @CurrentUser() user: AuthUser,
    @Body({ schema: mfaCodeSchema }) body: MfaCodeInput,
  ): Promise<RecoveryCodes> {
    if (!(await this.mfa.verifyTotp(user.id, body.code))) {
      throw invalidCode();
    }
    return { recoveryCodes: await this.mfa.generateRecoveryCodes(user.id) };
  }

  @SecondStepIfSetUp()
  @AuthenticatedOnly()
  @Post('disable')
  @HttpCode(204)
  @Throttle({ default: { limit: 10, ttl: minutes(15) } })
  @ApiOperation({ operationId: 'disableMfa', summary: 'Turn two-factor sign-in off' })
  @ApiNoContentResponse()
  async disable(
    @CurrentUser() user: AuthUser,
    @CurrentSession() session: SessionRecord,
    @Body({ schema: mfaCodeSchema }) body: MfaCodeInput,
  ): Promise<void> {
    if (!(await this.mfa.verifyTotp(user.id, body.code))) {
      throw invalidCode();
    }
    await this.mfa.disable(user.id);
    // The other sessions passed the second factor and would keep counting as verified.
    await this.sessions.revokeAll(user.id, { except: session.id });
  }
}
