import { Injectable } from '@nestjs/common';
import {
  AuthenticationRegistry,
  SessionCookieProvider,
  type SessionRecord,
} from '@nestjs/authentication';
import { AccessService } from './access.service.js';
import type { AuthUser } from './auth.types.js';

/**
 * Turns a session cookie into a user. It runs on every authenticated request,
 * so deactivating a user or changing their roles takes effect at once, not
 * when their session expires.
 */
@Injectable()
export class SessionAuth extends SessionCookieProvider<AuthUser> {
  constructor(
    private readonly access: AccessService,
    registry: AuthenticationRegistry,
  ) {
    super();
    registry.registerProvider(this);
  }

  validate(session: SessionRecord): Promise<AuthUser | null> {
    return this.access.findActiveUser(session.userId, session.mfa === 'verified');
  }
}
