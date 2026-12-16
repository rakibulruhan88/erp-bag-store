import { HttpStatus, Injectable } from '@nestjs/common';
import { SessionService, SignInService } from '@nestjs/authentication';
import {
  normalizeUsername,
  passwordProblems,
  type AuthUser,
  type ChangePasswordInput,
  type PreferencesInput,
  type SignInInput,
  type SignInResult,
} from '@bag-erp/shared';
import { rejection } from '../../common/errors/reject.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { AccessService } from './access.service.js';
import { PasswordService } from './password.service.js';

export const MAX_FAILED_SIGN_INS = 5;
export const LOCK_MINUTES = 15;

type FailureCause = 'unknown_user' | 'inactive' | 'locked' | 'bad_password';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly signInService: SignInService,
    private readonly sessions: SessionService,
  ) {}

  async signIn(input: SignInInput): Promise<SignInResult> {
    const username = normalizeUsername(input.username);
    const account = await this.prisma.user.findUnique({
      where: { username },
      select: { id: true, passwordHash: true, isActive: true, lockedUntil: true },
    });

    // Always verify, even for an unknown or locked account, so every refusal
    // costs the same time and says the same thing.
    const passwordOk = await this.passwords.verify(input.password, account?.passwordHash);
    const locked = !!account?.lockedUntil && account.lockedUntil > new Date();

    const cause: FailureCause | null = !account
      ? 'unknown_user'
      : !account.isActive
        ? 'inactive'
        : locked
          ? 'locked'
          : !passwordOk
            ? 'bad_password'
            : null;

    if (!account || cause) {
      const nowLocked =
        cause === 'bad_password' && account ? await this.countFailure(account.id) : false;
      await this.audit.record({
        action: nowLocked ? 'auth.account_locked' : 'auth.sign_in_failed',
        entityType: 'user',
        entityId: account?.id,
        // The typed username helps spot guessing. The password is never recorded.
        after: { username, cause },
      });
      throw rejection(
        HttpStatus.UNAUTHORIZED,
        'INVALID_CREDENTIALS',
        'Invalid username or password',
      );
    }

    await this.prisma.user.update({
      where: { id: account.id },
      data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() },
    });

    const user = await this.access.findActiveUser(account.id);
    if (!user) {
      throw rejection(
        HttpStatus.UNAUTHORIZED,
        'INVALID_CREDENTIALS',
        'Invalid username or password',
      );
    }

    const { session } = await this.signInService.signIn(user.id, { method: 'password' });
    // With an authenticator set up, the session is only half open: it counts
    // as signed in nowhere until the code is given.
    const pending = session.mfa === 'pending';
    await this.audit.record({
      action: pending ? 'auth.password_accepted' : 'auth.sign_in',
      actorUserId: user.id,
      entityType: 'session',
      entityId: session.id,
    });
    return pending ? { status: 'mfa_required' } : { status: 'signed_in', user };
  }

  /** Ends the session of this browser. Safe to call when there is none. */
  async signOut(actor: AuthUser | null, sessionId: string | null): Promise<void> {
    const ended = await this.signInService.signOut();
    if (ended && actor) {
      await this.audit.record({
        action: 'auth.sign_out',
        actorUserId: actor.id,
        entityType: 'session',
        entityId: sessionId ?? undefined,
      });
    }
  }

  async changePassword(
    user: AuthUser,
    currentSessionId: string,
    input: ChangePasswordInput,
  ): Promise<void> {
    const account = await this.prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      select: { passwordHash: true },
    });

    if (!(await this.passwords.verify(input.currentPassword, account.passwordHash))) {
      throw rejection(
        HttpStatus.BAD_REQUEST,
        'CURRENT_PASSWORD_WRONG',
        'Current password is wrong',
      );
    }
    if (input.newPassword === input.currentPassword) {
      throw rejection(
        HttpStatus.BAD_REQUEST,
        'PASSWORD_UNCHANGED',
        'New password must be different',
      );
    }
    const [problem] = passwordProblems(input.newPassword, user.username);
    if (problem) {
      throw rejection(
        HttpStatus.BAD_REQUEST,
        `PASSWORD_${problem}`,
        'New password is not acceptable',
      );
    }

    const passwordHash = await this.passwords.hash(input.newPassword);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { passwordHash, mustChangePassword: false, passwordChangedAt: new Date() },
      });
      await this.audit.record(
        {
          action: 'auth.password_changed',
          actorUserId: user.id,
          entityType: 'user',
          entityId: user.id,
        },
        tx,
      );
    });

    // Whoever else knew the old password is signed out; this browser stays in.
    await this.sessions.revokeAll(user.id, { except: currentSessionId });
  }

  /** Changes only what was sent; `null` puts an appearance choice back to the business default. */
  async updatePreferences(user: AuthUser, input: PreferencesInput): Promise<AuthUser> {
    const { locale, theme, colorMode, fontScale } = input;
    await this.prisma.user.update({
      where: { id: user.id },
      data: { locale, theme, colorMode, fontScale },
    });
    return {
      ...user,
      locale: locale ?? user.locale,
      appearance: {
        theme: theme === undefined ? user.appearance.theme : theme,
        colorMode: colorMode === undefined ? user.appearance.colorMode : colorMode,
        fontScale: fontScale === undefined ? user.appearance.fontScale : fontScale,
      },
    };
  }

  /**
   * Counts one wrong password and locks the account at the limit. A single
   * statement, so parallel guesses cannot slip past the count. Resolves
   * whether this failure locked the account.
   */
  private async countFailure(userId: string): Promise<boolean> {
    const rows = await this.prisma.$queryRaw<Array<{ locked: boolean }>>`
      UPDATE users
         SET failed_login_count = CASE WHEN failed_login_count + 1 >= ${MAX_FAILED_SIGN_INS}
                                       THEN 0 ELSE failed_login_count + 1 END,
             locked_until = CASE WHEN failed_login_count + 1 >= ${MAX_FAILED_SIGN_INS}
                                 THEN now() + make_interval(mins => ${LOCK_MINUTES})
                                 ELSE locked_until END
       WHERE id = ${userId}::uuid
   RETURNING failed_login_count = 0 AS locked`;
    return rows[0]?.locked ?? false;
  }
}
