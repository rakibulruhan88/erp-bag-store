import { Controller, Delete, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import {
  CurrentSession,
  CurrentUser,
  SessionService,
  type SessionRecord,
} from '@nestjs/authentication';
import { ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  sessionIdSchema,
  sessionListSchema,
  type AuthUser,
  type SessionList,
} from '@bag-erp/shared';
import { rejection } from '../../common/errors/reject.js';
import { responseSchema } from '../../common/openapi/zod-schema.js';
import { AuditService } from '../audit/audit.service.js';
import { AuthenticatedOnly } from './access.decorators.js';

const text = (value: unknown): string | null => (typeof value === 'string' ? value : null);

/** "Where you are signed in": a user's own sessions, and ending them. */
@ApiTags('auth')
@Controller('auth/sessions')
export class SessionsController {
  constructor(
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
  ) {}

  @AuthenticatedOnly()
  @Get()
  @ApiOperation({ operationId: 'listSessions', summary: 'Where you are signed in' })
  @ApiOkResponse({ schema: responseSchema(sessionListSchema) })
  async list(
    @CurrentUser() user: AuthUser,
    @CurrentSession() current: SessionRecord,
  ): Promise<SessionList> {
    const sessions = await this.sessions.list(user.id);
    return {
      sessions: sessions
        .map((session) => ({
          // The id is a hash of the cookie token: safe to show to its owner.
          id: session.id,
          createdAt: session.createdAt.toISOString(),
          lastActiveAt: session.lastActiveAt.toISOString(),
          userAgent: text(session.metadata?.userAgent),
          ip: text(session.metadata?.ip),
          current: session.id === current.id,
        }))
        .sort((a, b) => b.lastActiveAt.localeCompare(a.lastActiveAt)),
    };
  }

  @AuthenticatedOnly()
  @Post('revoke-others')
  @HttpCode(204)
  @ApiOperation({ operationId: 'revokeOtherSessions', summary: 'Sign out everywhere else' })
  @ApiNoContentResponse()
  async revokeOthers(
    @CurrentUser() user: AuthUser,
    @CurrentSession() current: SessionRecord,
  ): Promise<void> {
    await this.sessions.revokeAll(user.id, { except: current.id });
    await this.audit.record({
      action: 'auth.sessions_revoked',
      actorUserId: user.id,
      entityType: 'user',
      entityId: user.id,
    });
  }

  // Only a session of the caller can be ended here: anyone else's id is a 404.
  @AuthenticatedOnly()
  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ operationId: 'revokeSession', summary: 'Sign out one of your sessions' })
  @ApiNoContentResponse()
  async revoke(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: sessionIdSchema }) id: string,
  ): Promise<void> {
    if (!(await this.sessions.revoke(id, { userId: user.id }))) {
      throw rejection(HttpStatus.NOT_FOUND, 'SESSION_NOT_FOUND', 'No such session');
    }
    await this.audit.record({
      action: 'auth.session_revoked',
      actorUserId: user.id,
      entityType: 'session',
      entityId: id,
    });
  }
}
