import { Injectable } from '@nestjs/common';
import { currentRequestContext } from '../../common/http/request-context.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';

export interface AuditEntry {
  /** `module.event`, e.g. `auth.sign_in`, `user.create`. */
  action: string;
  /** Who did it. Leave out for events with no signed-in user. */
  actorUserId?: string | null;
  entityType?: string;
  entityId?: string;
  locationId?: string;
  /** State before and after the change. Never put a secret in either. */
  before?: Prisma.InputJsonValue;
  after?: Prisma.InputJsonValue;
}

/** Any client that can write: the service itself or an open transaction. */
type AuditWriter = Pick<PrismaService, 'auditLog'> | Prisma.TransactionClient;

/**
 * Writes the audit trail. The table is append-only (a database trigger
 * rejects UPDATE and DELETE), so an entry is permanent once written.
 */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Records one event. Pass `tx` to write inside a transaction, so the entry
   * exists if and only if the change it describes was committed.
   */
  async record(entry: AuditEntry, tx: AuditWriter = this.prisma): Promise<void> {
    const request = currentRequestContext();
    await tx.auditLog.create({
      data: {
        action: entry.action,
        actorUserId: entry.actorUserId ?? null,
        entityType: entry.entityType,
        entityId: entry.entityId,
        locationId: entry.locationId,
        before: entry.before,
        after: entry.after,
        ip: request?.ip,
        userAgent: request?.userAgent,
        requestId: request?.requestId,
      },
    });
  }
}
