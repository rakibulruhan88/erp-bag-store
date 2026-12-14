import { HttpStatus, Injectable } from '@nestjs/common';
import {
  APPROVAL_MINUTES,
  discountWithinLimit,
  hasPermission,
  normalizeUsername,
  PERMISSIONS,
  type ApprovalKind,
  type AuthUser,
  type Permission,
  type SaleApproval,
  type SetApprovalPinInput,
} from '@bag-erp/shared';
import { rejection } from '../../common/errors/reject.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { AccessService } from '../auth/access.service.js';
import { PasswordService } from '../auth/password.service.js';
import { discountLimitAt } from './discount-limits.js';

/** Wrong PINs in a row before the PIN stops working for a while. */
const MAX_PIN_FAILURES = 5;
const PIN_LOCK_MINUTES = 15;

const invalid = () =>
  rejection(HttpStatus.FORBIDDEN, 'APPROVAL_INVALID', 'That username and PIN do not match');
const locked = () =>
  rejection(
    HttpStatus.TOO_MANY_REQUESTS,
    'APPROVAL_LOCKED',
    'Too many wrong PINs; try again later',
  );

/**
 * What an approval from a request must match: who asks, where, and the
 * fingerprint of the exact cart or return (see `approval-fingerprint.ts`).
 */
export interface RemoteContext {
  actorId: string;
  locationId: string;
  kind: ApprovalKind;
  fingerprint: string;
}

const remoteRefused = (reason: string, message: string) =>
  rejection(HttpStatus.CONFLICT, reason, message);

/**
 * A manager standing at the counter approves what the cashier may not do
 * alone, by typing their username and a short PIN; or, from wherever they
 * are, by approving the cashier's request (`ApprovalRequestsService`). The PIN is hashed like a
 * password and locks after a few wrong tries; the approver must themselves
 * be allowed the discount at that store.
 */
@Injectable()
export class ApprovalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly access: AccessService,
    private readonly passwords: PasswordService,
  ) {}

  async isSet(actor: AuthUser): Promise<boolean> {
    const row = await this.prisma.user.findUnique({
      where: { id: actor.id },
      select: { approvalPinHash: true },
    });
    return Boolean(row?.approvalPinHash);
  }

  async setPin(actor: AuthUser, input: SetApprovalPinInput): Promise<void> {
    const row = await this.prisma.user.findUniqueOrThrow({
      where: { id: actor.id },
      select: { passwordHash: true },
    });
    if (!(await this.passwords.verify(input.password, row.passwordHash))) {
      throw rejection(HttpStatus.FORBIDDEN, 'CURRENT_PASSWORD_WRONG', 'The password is not right');
    }
    const hash = await this.passwords.hash(input.pin);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: actor.id },
        data: { approvalPinHash: hash, pinFailedCount: 0, pinLockedUntil: null },
      });
      await this.audit.record(
        {
          action: 'auth.approval_pin_set',
          actorUserId: actor.id,
          entityType: 'user',
          entityId: actor.id,
        },
        tx,
      );
    });
  }

  /**
   * The approver's id when the approval holds for a discount of `discount`
   * on a sale worth `gross` before discount, at `locationId`.
   */
  async approveDiscount(
    seller: AuthUser,
    locationId: string,
    approval: SaleApproval,
    gross: string,
    discount: string,
    remote?: RemoteContext,
  ): Promise<string> {
    const approver = await this.approverOf(approval, remote);
    if (approver.id === seller.id) {
      throw rejection(
        HttpStatus.FORBIDDEN,
        'CANNOT_DECIDE_OWN',
        'Someone other than the seller must approve it',
      );
    }
    const user = await this.access.findActiveUser(approver.id);
    if (!user || !hasPermission(user, PERMISSIONS.DISCOUNT_GIVE, locationId)) {
      throw rejection(
        HttpStatus.FORBIDDEN,
        'APPROVER_LIMIT',
        'The approver may not give this discount here either',
      );
    }
    const limit = await discountLimitAt(this.prisma, user, locationId);
    if (!discountWithinLimit(gross, discount, limit)) {
      throw rejection(
        HttpStatus.FORBIDDEN,
        'APPROVER_LIMIT',
        'The approver may not give this discount here either',
      );
    }
    return approver.id;
  }

  /**
   * The approver's id when the approval holds for something only holders of
   * `permission` at `locationId` may do, such as a late return or a void.
   * The approver is never `notId` (the person asking, or who made the sale).
   */
  async approveAction(
    locationId: string,
    approval: SaleApproval,
    permission: Permission,
    notIds: string[],
    remote?: RemoteContext,
  ): Promise<string> {
    const approver = await this.approverOf(approval, remote);
    if (notIds.includes(approver.id)) {
      throw rejection(HttpStatus.FORBIDDEN, 'CANNOT_DECIDE_OWN', 'Someone else must approve it');
    }
    const user = await this.access.findActiveUser(approver.id);
    if (!user || !hasPermission(user, permission, locationId)) {
      throw rejection(
        HttpStatus.FORBIDDEN,
        'APPROVER_NOT_ALLOWED',
        'The approver may not allow this here',
      );
    }
    return approver.id;
  }

  /**
   * Marks a request's approval used, in the transaction of the sale or
   * return it allowed: rolled back with it, and never used twice.
   */
  async consume(tx: Prisma.TransactionClient, approval: SaleApproval | null | undefined) {
    if (!approval || !('requestId' in approval)) {
      return;
    }
    const used = await tx.$executeRaw`
      UPDATE approval_requests SET status = 'USED', used_at = now()
       WHERE id = ${approval.requestId}::uuid AND status = 'APPROVED'`;
    if (used === 0) {
      throw remoteRefused('APPROVAL_REQUEST_USED', 'This approval was already used');
    }
  }

  private async approverOf(
    approval: SaleApproval,
    remote: RemoteContext | undefined,
  ): Promise<{ id: string }> {
    if ('pin' in approval) {
      return this.checkPin(approval);
    }
    if (!remote) {
      throw remoteRefused('APPROVAL_REQUEST_INVALID', 'This needs a PIN at the counter');
    }
    const row = await this.prisma.approvalRequest.findUnique({ where: { id: approval.requestId } });
    if (
      !row ||
      row.requestedById !== remote.actorId ||
      row.locationId !== remote.locationId ||
      row.kind !== remote.kind
    ) {
      throw remoteRefused('APPROVAL_REQUEST_INVALID', 'No such approval for this counter');
    }
    if (row.fingerprint !== remote.fingerprint) {
      throw remoteRefused(
        'APPROVAL_REQUEST_CHANGED',
        'The cart changed after it was approved; ask again',
      );
    }
    if (row.status === 'USED') {
      throw remoteRefused('APPROVAL_REQUEST_USED', 'This approval was already used');
    }
    if (row.status !== 'APPROVED' || !row.decidedById || !row.decidedAt) {
      throw remoteRefused('APPROVAL_REQUEST_NOT_APPROVED', 'This request was not approved');
    }
    if (row.decidedAt.getTime() + APPROVAL_MINUTES * 60_000 < Date.now()) {
      throw remoteRefused('APPROVAL_REQUEST_EXPIRED', 'This approval has expired; ask again');
    }
    return { id: row.decidedById };
  }

  private async checkPin(approval: { username: string; pin: string }): Promise<{ id: string }> {
    const row = await this.prisma.user.findUnique({
      where: { username: normalizeUsername(approval.username) },
      select: { id: true, isActive: true, approvalPinHash: true, pinLockedUntil: true },
    });
    if (row?.pinLockedUntil && row.pinLockedUntil > new Date()) {
      throw locked();
    }
    // A manager who never set a PIN is told so, not that they typed it wrong.
    if (row?.isActive && !row.approvalPinHash) {
      throw rejection(
        HttpStatus.FORBIDDEN,
        'APPROVAL_NO_PIN',
        'This manager has not set an approval PIN yet',
      );
    }
    // Each try is counted before the PIN is checked, in one statement, so
    // guesses sent all at once cannot slip past the lock together.
    if (row && !(await this.takeAttempt(row.id))) {
      throw locked();
    }
    // Checked even without an account, so an unknown name takes as long as a wrong PIN.
    const right = await this.passwords.verify(approval.pin, row?.approvalPinHash);
    if (!row || !row.isActive || !right) {
      throw invalid();
    }
    await this.prisma.user.update({
      where: { id: row.id },
      data: { pinFailedCount: 0, pinLockedUntil: null },
    });
    return { id: row.id };
  }

  /**
   * Uses up one of the approver's tries; false when they are locked. The
   * last allowed try locks them at once (a right PIN then unlocks them), and
   * an expired lock starts the count again.
   */
  private async takeAttempt(userId: string): Promise<boolean> {
    const rows = await this.prisma.$queryRaw<Array<{ id: string }>>`
      UPDATE users
         SET pin_failed_count = CASE WHEN pin_locked_until IS NULL THEN pin_failed_count + 1 ELSE 1 END,
             pin_locked_until =
               CASE WHEN (CASE WHEN pin_locked_until IS NULL THEN pin_failed_count + 1 ELSE 1 END)
                         >= ${MAX_PIN_FAILURES}
                    THEN now() + make_interval(mins => ${PIN_LOCK_MINUTES})
                    ELSE NULL END
       WHERE id = ${userId}::uuid
         AND (pin_locked_until IS NULL OR pin_locked_until <= now())
   RETURNING id::text`;
    return rows.length > 0;
  }
}
