import { HttpStatus, Injectable } from '@nestjs/common';
import { MfaService, SessionService } from '@nestjs/authentication';
import {
  DEFAULT_LOCALE,
  isLocale,
  hasGlobalPermission,
  hasPermission,
  locationsWithPermission,
  OWNER_ROLE_KEY,
  PERMISSIONS,
  toOffset,
  toPage,
  type AuthUser,
  type CreateUserInput,
  type ManagedUser,
  type ManagedUserPage,
  type Permission,
  type RoleAssignment,
  type TemporaryPassword,
  type UpdateUserInput,
  type UserListQuery,
} from '@bag-erp/shared';
import { rejection } from '../../common/errors/reject.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { PasswordService } from '../auth/password.service.js';
import { temporaryPassword } from './temporary-password.js';

const USER_SELECT = {
  id: true,
  username: true,
  fullName: true,
  phone: true,
  locale: true,
  isActive: true,
  mustChangePassword: true,
  lockedUntil: true,
  lastLoginAt: true,
  createdAt: true,
  roles: {
    select: {
      role: { select: { id: true, key: true, name: true } },
      location: { select: { id: true, code: true, name: true } },
    },
    orderBy: { createdAt: 'asc' },
  },
} satisfies Prisma.UserSelect;

type UserRow = Prisma.UserGetPayload<{ select: typeof USER_SELECT }>;

const notFound = () => rejection(HttpStatus.NOT_FOUND, 'USER_NOT_FOUND', 'No such user');

const isOwner = (user: { roles: Array<{ role: { key: string } }> }) =>
  user.roles.some(({ role }) => role.key === OWNER_ROLE_KEY);

const actorIsOwner = (actor: AuthUser) =>
  actor.grants.some((grant) => grant.role.key === OWNER_ROLE_KEY);

/**
 * User administration. Three rules run through every method:
 *
 * - **Reach.** An administrator sees and changes only users whose roles sit
 *   where the administrator holds the permission. Someone managing one store
 *   cannot touch a user who also works elsewhere.
 * - **No escalation.** Nobody hands out a role stronger than their own
 *   permissions at that location, and only an owner manages an owner.
 * - **Not yourself.** Roles, deactivation and resets of your own account go
 *   through someone else, which also guarantees an owner always remains.
 */
@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly audit: AuditService,
    private readonly sessions: SessionService,
    private readonly mfa: MfaService,
  ) {}

  async list(actor: AuthUser, query: UserListQuery): Promise<ManagedUserPage> {
    const where: Prisma.UserWhereInput = {
      AND: [
        this.within(actor, PERMISSIONS.USER_VIEW),
        query.status === 'all' ? {} : { isActive: query.status === 'active' },
        query.search
          ? {
              OR: [
                { username: { contains: query.search.toLowerCase() } },
                { fullName: { contains: query.search, mode: 'insensitive' } },
                { phone: { contains: query.search } },
              ],
            }
          : {},
      ],
    };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        select: USER_SELECT,
        orderBy: [{ isActive: 'desc' }, { fullName: 'asc' }, { id: 'asc' }],
        ...toOffset(query),
      }),
      this.prisma.user.count({ where }),
    ]);
    return toPage(await this.present(rows), total, query);
  }

  async get(actor: AuthUser, id: string): Promise<ManagedUser> {
    const row = await this.prisma.user.findFirst({
      where: { id, AND: [this.within(actor, PERMISSIONS.USER_VIEW)] },
      select: USER_SELECT,
    });
    if (!row) {
      throw notFound();
    }
    return this.presentOne(row);
  }

  async create(actor: AuthUser, input: CreateUserInput): Promise<TemporaryPassword> {
    await this.assertMayAssign(actor, input.roles);

    const password = temporaryPassword();
    const passwordHash = await this.passwords.hash(password);

    try {
      const row = await this.prisma.$transaction(async (tx) => {
        const created = await tx.user.create({
          data: {
            username: input.username,
            fullName: input.fullName,
            phone: input.phone ?? null,
            locale: input.locale,
            passwordHash,
            mustChangePassword: true,
            createdById: actor.id,
            roles: { create: input.roles },
          },
          select: USER_SELECT,
        });
        await this.audit.record(
          {
            action: 'user.create',
            actorUserId: actor.id,
            entityType: 'user',
            entityId: created.id,
            after: snapshot(created),
          },
          tx,
        );
        return created;
      });
      return { user: await this.presentOne(row), temporaryPassword: password };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw rejection(HttpStatus.CONFLICT, 'USERNAME_TAKEN', 'That username is already in use');
      }
      throw error;
    }
  }

  async update(actor: AuthUser, id: string, input: UpdateUserInput): Promise<ManagedUser> {
    const before = await this.manageable(actor, id);

    const row = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id },
        data: { fullName: input.fullName, phone: input.phone, locale: input.locale },
        select: USER_SELECT,
      });
      await this.audit.record(
        {
          action: 'user.update',
          actorUserId: actor.id,
          entityType: 'user',
          entityId: id,
          before: { fullName: before.fullName, phone: before.phone, locale: before.locale },
          after: { fullName: updated.fullName, phone: updated.phone, locale: updated.locale },
        },
        tx,
      );
      return updated;
    });
    return this.presentOne(row);
  }

  async setRoles(actor: AuthUser, id: string, roles: RoleAssignment[]): Promise<ManagedUser> {
    this.assertNotSelf(actor, id);
    const before = await this.manageable(actor, id);
    await this.assertMayAssign(actor, roles);

    const row = await this.prisma.$transaction(async (tx) => {
      await tx.userRole.deleteMany({ where: { userId: id } });
      await tx.userRole.createMany({ data: roles.map((role) => ({ userId: id, ...role })) });
      const updated = await tx.user.findUniqueOrThrow({ where: { id }, select: USER_SELECT });
      await this.audit.record(
        {
          action: 'user.roles_changed',
          actorUserId: actor.id,
          entityType: 'user',
          entityId: id,
          before: { roles: snapshot(before).roles },
          after: { roles: snapshot(updated).roles },
        },
        tx,
      );
      return updated;
    });
    return this.presentOne(row);
  }

  async setActive(actor: AuthUser, id: string, isActive: boolean): Promise<ManagedUser> {
    this.assertNotSelf(actor, id);
    await this.manageable(actor, id);

    const row = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id },
        data: { isActive },
        select: USER_SELECT,
      });
      await this.audit.record(
        {
          action: isActive ? 'user.activate' : 'user.deactivate',
          actorUserId: actor.id,
          entityType: 'user',
          entityId: id,
        },
        tx,
      );
      return updated;
    });
    if (!isActive) {
      // Already cut off at the next request; this also empties "where signed in".
      await this.sessions.revokeAll(id);
    }
    return this.presentOne(row);
  }

  /** A new one-time password. The old one, every session and any lock are gone. */
  async resetPassword(actor: AuthUser, id: string): Promise<TemporaryPassword> {
    this.assertNotSelf(actor, id);
    await this.manageable(actor, id);

    const password = temporaryPassword();
    const passwordHash = await this.passwords.hash(password);

    const row = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id },
        data: {
          passwordHash,
          mustChangePassword: true,
          failedLoginCount: 0,
          lockedUntil: null,
          passwordChangedAt: new Date(),
        },
        select: USER_SELECT,
      });
      await this.audit.record(
        {
          action: 'user.password_reset',
          actorUserId: actor.id,
          entityType: 'user',
          entityId: id,
        },
        tx,
      );
      return updated;
    });
    await this.sessions.revokeAll(id);
    return { user: await this.presentOne(row), temporaryPassword: password };
  }

  /** For a lost phone with no recovery codes left: the user sets two-step sign-in up again. */
  async resetMfa(actor: AuthUser, id: string): Promise<ManagedUser> {
    this.assertNotSelf(actor, id);
    const row = await this.manageable(actor, id);

    await this.mfa.disable(id);
    await this.sessions.revokeAll(id);
    await this.audit.record({
      action: 'user.mfa_reset',
      actorUserId: actor.id,
      entityType: 'user',
      entityId: id,
    });
    return this.presentOne(row);
  }

  async unlock(actor: AuthUser, id: string): Promise<ManagedUser> {
    await this.manageable(actor, id);

    const row = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id },
        data: { failedLoginCount: 0, lockedUntil: null },
        select: USER_SELECT,
      });
      await this.audit.record(
        { action: 'user.unlock', actorUserId: actor.id, entityType: 'user', entityId: id },
        tx,
      );
      return updated;
    });
    return this.presentOne(row);
  }

  /** Signs the user out everywhere. Needs `session.manage` over all of the user's roles. */
  async revokeSessions(actor: AuthUser, id: string): Promise<void> {
    await this.reachable(actor, id, PERMISSIONS.SESSION_MANAGE);
    await this.sessions.revokeAll(id);
    await this.audit.record({
      action: 'user.sessions_revoked',
      actorUserId: actor.id,
      entityType: 'user',
      entityId: id,
    });
  }

  // Rules

  /** A filter matching the users an actor may reach with a permission. */
  private within(actor: AuthUser, permission: Permission): Prisma.UserWhereInput {
    const locations = locationsWithPermission(actor, permission);
    return locations === 'all' ? {} : { roles: { some: { locationId: { in: locations } } } };
  }

  /**
   * A user the actor may change: within reach, and holding no more authority
   * than the actor could have given them. Otherwise resetting their password
   * would hand the actor the user's stronger role.
   */
  private async manageable(actor: AuthUser, id: string): Promise<UserRow> {
    const target = await this.reachable(actor, id, PERMISSIONS.USER_MANAGE);
    await this.assertMayAssign(
      actor,
      target.roles.map(({ role, location }) => ({
        roleId: role.id,
        locationId: location?.id ?? null,
      })),
      'USER_OUTRANKS_YOU',
    );
    return target;
  }

  /**
   * The target, if the actor holds `permission` over every one of its roles.
   * Seeing a user through one shared location is not enough to change them.
   */
  private async reachable(actor: AuthUser, id: string, permission: Permission): Promise<UserRow> {
    const target = await this.prisma.user.findFirst({
      where: { id, AND: [this.within(actor, permission)] },
      select: USER_SELECT,
    });
    if (!target) {
      throw notFound();
    }

    const locations = locationsWithPermission(actor, permission);
    const outOfReach =
      locations !== 'all' &&
      target.roles.some(({ location }) => location === null || !locations.includes(location.id));
    if (outOfReach) {
      throw rejection(
        HttpStatus.FORBIDDEN,
        'USER_OUT_OF_REACH',
        'This user also works where you have no authority',
      );
    }
    if (isOwner(target) && !actorIsOwner(actor)) {
      throw rejection(HttpStatus.FORBIDDEN, 'OWNER_ONLY', 'Only an owner can change an owner');
    }
    return target;
  }

  private assertNotSelf(actor: AuthUser, id: string): void {
    if (actor.id === id) {
      throw rejection(
        HttpStatus.BAD_REQUEST,
        'CANNOT_ACT_ON_SELF',
        'Ask another administrator to make this change to your own account',
      );
    }
  }

  /**
   * Refuses any assignment that would give away more than the actor has:
   * the right to manage users at that location, and every permission of the
   * role there. The owner role is global and only an owner grants it.
   */
  private async assertMayAssign(
    actor: AuthUser,
    assignments: RoleAssignment[],
    refusal: 'CANNOT_GRANT_ROLE' | 'USER_OUTRANKS_YOU' = 'CANNOT_GRANT_ROLE',
  ): Promise<void> {
    const [roles, locations] = await Promise.all([
      this.prisma.role.findMany({
        where: { id: { in: assignments.map((item) => item.roleId) } },
        select: { id: true, key: true, permissions: { select: { permission: true } } },
      }),
      this.prisma.location.findMany({
        where: {
          isActive: true,
          id: { in: assignments.flatMap((item) => (item.locationId ? [item.locationId] : [])) },
        },
        select: { id: true },
      }),
    ]);

    for (const { roleId, locationId } of assignments) {
      const role = roles.find((candidate) => candidate.id === roleId);
      if (!role) {
        throw rejection(HttpStatus.BAD_REQUEST, 'ROLE_NOT_FOUND', 'No such role');
      }
      if (locationId && !locations.some((location) => location.id === locationId)) {
        throw rejection(HttpStatus.BAD_REQUEST, 'LOCATION_NOT_FOUND', 'No such location');
      }

      if (role.key === OWNER_ROLE_KEY) {
        if (!actorIsOwner(actor)) {
          throw rejection(HttpStatus.FORBIDDEN, 'OWNER_ONLY', 'Only an owner can make an owner');
        }
        if (locationId) {
          throw rejection(
            HttpStatus.BAD_REQUEST,
            'OWNER_ROLE_IS_GLOBAL',
            'The owner role applies everywhere',
          );
        }
        continue;
      }

      const holds = (permission: Permission) =>
        locationId
          ? hasPermission(actor, permission, locationId)
          : hasGlobalPermission(actor, permission);
      const mayGrant =
        holds(PERMISSIONS.USER_MANAGE) &&
        role.permissions.every(({ permission }) => holds(permission as Permission));
      if (!mayGrant) {
        throw refusal === 'CANNOT_GRANT_ROLE'
          ? rejection(
              HttpStatus.FORBIDDEN,
              'CANNOT_GRANT_ROLE',
              'You cannot give a role with more authority than your own',
            )
          : rejection(
              HttpStatus.FORBIDDEN,
              'USER_OUTRANKS_YOU',
              'This user has more authority than you; ask someone above them',
            );
      }
    }
  }

  // Presentation

  private async presentOne(row: UserRow): Promise<ManagedUser> {
    const [user] = await this.present([row]);
    if (!user) {
      throw notFound();
    }
    return user;
  }

  private async present(rows: UserRow[]): Promise<ManagedUser[]> {
    const enrolled = new Set(
      (
        await this.prisma.mfaAuthenticator.findMany({
          where: { userId: { in: rows.map((row) => row.id) }, confirmed: true },
          select: { userId: true },
        })
      ).map((row) => row.userId),
    );
    const now = new Date();

    return rows.map((row) => ({
      id: row.id,
      username: row.username,
      fullName: row.fullName,
      phone: row.phone,
      locale: isLocale(row.locale) ? row.locale : DEFAULT_LOCALE,
      isActive: row.isActive,
      mustChangePassword: row.mustChangePassword,
      mfaEnrolled: enrolled.has(row.id),
      lockedUntil: row.lockedUntil && row.lockedUntil > now ? row.lockedUntil.toISOString() : null,
      lastLoginAt: row.lastLoginAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
      roles: row.roles,
    }));
  }
}

/** What the audit trail keeps of a user: enough to see what changed, nothing secret. */
function snapshot(row: UserRow) {
  return {
    username: row.username,
    fullName: row.fullName,
    roles: row.roles.map(({ role, location }) => ({
      role: role.key,
      location: location?.code ?? null,
    })),
  };
}
