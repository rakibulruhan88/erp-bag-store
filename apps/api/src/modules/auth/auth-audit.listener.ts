import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { AuthenticationEvents, type AuthenticationEvent } from '@nestjs/authentication';
import type { Subscription } from 'rxjs';
import { AuditService } from '../audit/audit.service.js';

/** The package events worth a line in the audit trail, and what to call them. */
const ACTIONS: Partial<Record<AuthenticationEvent['type'], string>> = {
  'mfa-verified': 'auth.mfa_verified',
  'mfa-failed': 'auth.mfa_failed',
  'mfa-enabled': 'auth.mfa_enabled',
  'mfa-disabled': 'auth.mfa_disabled',
  'recovery-codes-generated': 'auth.recovery_codes_generated',
};

/**
 * Writes what @nestjs/authentication reports about second factors into the
 * audit trail. Events are emitted while the request is still being handled,
 * so each entry carries the request's address and id.
 */
@Injectable()
export class AuthAuditListener implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AuthAuditListener.name);
  private subscription?: Subscription;

  constructor(
    private readonly events: AuthenticationEvents,
    private readonly audit: AuditService,
  ) {}

  onModuleInit(): void {
    this.subscription = this.events.events$.subscribe((event) => {
      const action = ACTIONS[event.type];
      if (!action || !('userId' in event) || !event.userId) {
        return;
      }
      this.audit
        .record({ action, actorUserId: event.userId, entityType: 'user', entityId: event.userId })
        .catch((error: unknown) => {
          this.logger.error(
            `Could not record ${action}`,
            error instanceof Error ? error.stack : '',
          );
        });
    });
  }

  onModuleDestroy(): void {
    this.subscription?.unsubscribe();
  }
}
