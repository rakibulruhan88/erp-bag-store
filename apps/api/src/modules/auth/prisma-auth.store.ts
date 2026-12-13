import { Injectable } from '@nestjs/common';
import {
  AuthenticationStorage,
  type MfaState,
  type MfaStore,
  type SessionRecord,
  type SessionStore,
  type TotpRecord,
} from '@nestjs/authentication';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';

type SessionRow = Prisma.AuthSessionGetPayload<object>;

/**
 * Keeps @nestjs/authentication's sessions and second factors in PostgreSQL.
 * The rule of each method is documented on `SessionStore` and `MfaStore`;
 * the package's own contract tests, races included, run against this class
 * in `test/auth-store.e2e-spec.ts`. Several methods must be one atomic
 * statement: do not split any of them into a read followed by a write.
 */
@Injectable()
export class PrismaAuthStore implements SessionStore, MfaStore {
  constructor(
    private readonly prisma: PrismaService,
    storage: AuthenticationStorage,
  ) {
    storage.registerSource({ sessions: this, mfa: this });
  }

  async getSession(id: string): Promise<SessionRecord | undefined> {
    const row = await this.prisma.authSession.findUnique({ where: { id } });
    return row ? toRecord(row) : undefined;
  }

  async createSession(record: SessionRecord): Promise<void> {
    await this.prisma.authSession.create({
      data: {
        id: record.id,
        userId: record.userId,
        createdAt: record.createdAt,
        expiresAt: record.expiresAt,
        lastActiveAt: record.lastActiveAt,
        mfa: record.mfa ?? null,
        metadata: (record.metadata as Prisma.InputJsonObject | undefined) ?? undefined,
      },
    });
    // Keeps the table bounded. The clock is the package's, never the database's.
    await this.prisma.authSession.deleteMany({ where: { expiresAt: { lt: record.createdAt } } });
  }

  async touchSession(id: string, lastActiveAt: Date): Promise<void> {
    // One conditional write: a session deleted meanwhile is not brought back,
    // and the time only moves forward.
    await this.prisma.authSession.updateMany({
      where: { id, lastActiveAt: { lt: lastActiveAt } },
      data: { lastActiveAt },
    });
  }

  async deleteSession(id: string): Promise<boolean> {
    const { count } = await this.prisma.authSession.deleteMany({ where: { id } });
    return count > 0;
  }

  async listUserSessions(userId: string): Promise<SessionRecord[]> {
    const rows = await this.prisma.authSession.findMany({ where: { userId } });
    return rows.map(toRecord);
  }

  async deleteUserSessions(userId: string): Promise<void> {
    await this.prisma.authSession.deleteMany({ where: { userId } });
  }

  // Second factor

  async getTotp(userId: string): Promise<TotpRecord | undefined> {
    const row = await this.prisma.mfaAuthenticator.findUnique({ where: { userId } });
    if (!row) {
      return undefined;
    }
    return {
      secret: row.secret,
      confirmed: row.confirmed,
      ...(row.pendingSecret !== null ? { pendingSecret: row.pendingSecret } : {}),
      ...(row.lastUsedStep !== null ? { lastUsedStep: row.lastUsedStep } : {}),
    };
  }

  async saveTotp(userId: string, record: TotpRecord | null): Promise<void> {
    if (!record) {
      await this.prisma.mfaAuthenticator.deleteMany({ where: { userId } });
      return;
    }
    // One upsert that never lowers the claimed step: the record may have been
    // read before a concurrent claim, and must not reopen the code it used.
    await this.prisma.$executeRaw`
      INSERT INTO mfa_authenticators (user_id, secret, confirmed, pending_secret, last_used_step)
      VALUES (${userId}, ${record.secret}, ${record.confirmed}, ${record.pendingSecret ?? null},
              ${record.lastUsedStep ?? null})
      ON CONFLICT (user_id) DO UPDATE
         SET secret = EXCLUDED.secret,
             confirmed = EXCLUDED.confirmed,
             pending_secret = EXCLUDED.pending_secret,
             last_used_step = GREATEST(mfa_authenticators.last_used_step, EXCLUDED.last_used_step)`;
  }

  async claimTotpStep(userId: string, step: number): Promise<boolean> {
    // Conditional: a code's time step is accepted once, whoever asks first.
    const { count } = await this.prisma.mfaAuthenticator.updateMany({
      where: { userId, OR: [{ lastUsedStep: null }, { lastUsedStep: { lt: step } }] },
      data: { lastUsedStep: step },
    });
    return count === 1;
  }

  async saveRecoveryCodes(userId: string, hashes: string[]): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.mfaRecoveryCode.deleteMany({ where: { userId } }),
      this.prisma.mfaRecoveryCode.createMany({
        data: [...new Set(hashes)].map((codeHash) => ({ userId, codeHash })),
      }),
    ]);
  }

  async consumeRecoveryCode(userId: string, hash: string): Promise<boolean> {
    // Conditional: of two requests with the same code, one deletes the row.
    const { count } = await this.prisma.mfaRecoveryCode.deleteMany({
      where: { userId, codeHash: hash },
    });
    return count === 1;
  }

  countRecoveryCodes(userId: string): Promise<number> {
    return this.prisma.mfaRecoveryCode.count({ where: { userId } });
  }

  async recordMfaFailure(userId: string, windowMs: number, now: number): Promise<number> {
    // Insert, then count, each committed on its own (no transaction): every
    // attempt counts itself and all those recorded before it.
    await this.prisma.mfaFailure.create({ data: { userId, failedAt: new Date(now) } });
    const failures = await this.countMfaFailures(userId, windowMs, now);
    await this.prisma.mfaFailure.deleteMany({
      where: { failedAt: { lte: new Date(now - windowMs) } },
    });
    return failures;
  }

  countMfaFailures(userId: string, windowMs: number, now: number): Promise<number> {
    return this.prisma.mfaFailure.count({
      where: { userId, failedAt: { gt: new Date(now - windowMs) } },
    });
  }

  async clearMfaFailures(userId: string): Promise<void> {
    await this.prisma.mfaFailure.deleteMany({ where: { userId } });
  }
}

// Optional fields come back absent, never null: the store contract requires it.
function toRecord(row: SessionRow): SessionRecord {
  return {
    id: row.id,
    userId: row.userId,
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
    lastActiveAt: row.lastActiveAt,
    ...(row.mfa ? { mfa: row.mfa as MfaState } : {}),
    ...(row.metadata !== null ? { metadata: row.metadata as Record<string, unknown> } : {}),
  };
}
