import { randomBytes } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import {
  ALL_PERMISSIONS,
  hasGlobalPermission,
  isPermission,
  OWNER_ROLE_KEY,
  PERMISSIONS,
  roleNeedsMfa,
  type AuthUser,
  type ManagedRole,
  type SaveRoleInput,
  type RoleDiscountLimitInput,
} from '@bag-erp/shared';
import { rejection } from '../../common/errors/reject.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';

const ROLE_SELECT = {
  id: true,
  key: true,
  name: true,
  isSystem: true,
  requiresMfa: true,
  maxDiscountPercent: true,
  maxDiscountAmount: true,
  permissions: { select: { permission: true } },
  _count: { select: { users: true } },
} satisfies Prisma.RoleSelect;

type RoleRow = Prisma.RoleGetPayload<{ select: typeof ROLE_SELECT }>;

/**
 * Roles are sets of permissions. The built-in ones follow the software and
 * are read-only; an owner adds custom roles for anything they do not cover.
 * Changing a role takes effect for everyone who holds it at their next request.
 */
@Injectable()
export class RolesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(): Promise<ManagedRole[]> {
    const rows = await this.prisma.role.findMany({
      select: ROLE_SELECT,
      orderBy: [{ isSystem: 'desc' }, { createdAt: 'asc' }],
    });
    return rows.map(present);
  }

  async create(actor: AuthUser, input: SaveRoleInput): Promise<ManagedRole> {
    this.assertMayDefine(actor, input);
    await this.assertNameFree(input.name);

    const row = await this.prisma.$transaction(async (tx) => {
      const created = await tx.role.create({
        data: {
          key: customKey(input.name),
          name: input.name,
          requiresMfa: input.requiresMfa || roleNeedsMfa(input.permissions),
          permissions: { create: input.permissions.map((permission) => ({ permission })) },
        },
        select: ROLE_SELECT,
      });
      await this.audit.record(
        {
          action: 'role.create',
          actorUserId: actor.id,
          entityType: 'role',
          entityId: created.id,
          after: snapshot(created),
        },
        tx,
      );
      return created;
    });
    return present(row);
  }

  async update(actor: AuthUser, id: string, input: SaveRoleInput): Promise<ManagedRole> {
    const before = await this.editable(actor, id);
    this.assertMayDefine(actor, input);
    await this.assertNameFree(input.name, id);

    const row = await this.prisma.$transaction(async (tx) => {
      await tx.rolePermission.deleteMany({ where: { roleId: id } });
      const updated = await tx.role.update({
        where: { id },
        data: {
          name: input.name,
          requiresMfa: input.requiresMfa || roleNeedsMfa(input.permissions),
          permissions: { create: input.permissions.map((permission) => ({ permission })) },
        },
        select: ROLE_SELECT,
      });
      await this.audit.record(
        {
          action: 'role.update',
          actorUserId: actor.id,
          entityType: 'role',
          entityId: id,
          before: snapshot(before),
          after: snapshot(updated),
        },
        tx,
      );
      return updated;
    });
    return present(row);
  }

  async remove(actor: AuthUser, id: string): Promise<void> {
    const role = await this.editable(actor, id);
    if (role._count.users > 0) {
      throw rejection(
        HttpStatus.CONFLICT,
        'ROLE_IN_USE',
        'Take this role away from its users before deleting it',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.role.delete({ where: { id } });
      await this.audit.record(
        {
          action: 'role.delete',
          actorUserId: actor.id,
          entityType: 'role',
          entityId: id,
          before: snapshot(role),
        },
        tx,
      );
    });
  }

  // Rules

  /** A custom role, for someone who may define roles for the whole business. */
  private async editable(actor: AuthUser, id: string): Promise<RoleRow> {
    this.assertGlobal(actor);
    const role = await this.prisma.role.findUnique({ where: { id }, select: ROLE_SELECT });
    if (!role) {
      throw rejection(HttpStatus.NOT_FOUND, 'ROLE_NOT_FOUND', 'No such role');
    }
    if (role.isSystem) {
      throw rejection(
        HttpStatus.BAD_REQUEST,
        'SYSTEM_ROLE_LOCKED',
        'Built-in roles cannot be changed; create a custom role instead',
      );
    }
    return role;
  }

  /** Sets the discount limit, on built-in roles too; the owner's role has none. */
  async setDiscountLimit(
    actor: AuthUser,
    id: string,
    input: RoleDiscountLimitInput,
  ): Promise<ManagedRole> {
    this.assertGlobal(actor);
    const before = await this.prisma.role.findUnique({ where: { id }, select: ROLE_SELECT });
    if (!before) {
      throw rejection(HttpStatus.NOT_FOUND, 'ROLE_NOT_FOUND', 'No such role');
    }
    if (before.key === OWNER_ROLE_KEY) {
      throw rejection(
        HttpStatus.BAD_REQUEST,
        'SYSTEM_ROLE_LOCKED',
        "The owner's role has no discount limit",
      );
    }
    // Nobody but an owner raises the limit of a role they hold themselves.
    const isOwner = actor.grants.some((grant) => grant.role.key === OWNER_ROLE_KEY);
    if (!isOwner && actor.grants.some((grant) => grant.role.key === before.key)) {
      throw rejection(
        HttpStatus.BAD_REQUEST,
        'CANNOT_ACT_ON_SELF',
        'Ask another administrator to change the limit of a role you hold',
      );
    }
    const row = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.role.update({
        where: { id },
        data: { maxDiscountPercent: input.percent, maxDiscountAmount: input.amount },
        select: ROLE_SELECT,
      });
      await this.audit.record(
        {
          action: 'role.discount_limit',
          actorUserId: actor.id,
          entityType: 'role',
          entityId: id,
          before: present(before).discountLimit,
          after: present(updated).discountLimit,
        },
        tx,
      );
      return updated;
    });
    return present(row);
  }

  // A role is used at every location, so defining one needs authority everywhere.
  private assertGlobal(actor: AuthUser): void {
    if (!hasGlobalPermission(actor, PERMISSIONS.ROLE_MANAGE)) {
      throw rejection(HttpStatus.FORBIDDEN, 'PERMISSION_DENIED', 'You do not have permission');
    }
  }

  /** Nobody puts a permission into a role that they do not hold themselves. */
  private assertMayDefine(actor: AuthUser, input: SaveRoleInput): void {
    this.assertGlobal(actor);
    if (!input.permissions.every((permission) => hasGlobalPermission(actor, permission))) {
      throw rejection(
        HttpStatus.FORBIDDEN,
        'CANNOT_GRANT_PERMISSION',
        'You cannot put a permission you do not hold into a role',
      );
    }
  }

  private async assertNameFree(name: string, exceptId?: string): Promise<void> {
    const clash = await this.prisma.role.findFirst({
      where: { name: { equals: name, mode: 'insensitive' }, NOT: exceptId ? { id: exceptId } : {} },
      select: { id: true },
    });
    if (clash) {
      throw rejection(HttpStatus.CONFLICT, 'ROLE_NAME_TAKEN', 'A role with this name exists');
    }
  }
}

function present(row: RoleRow): ManagedRole {
  return {
    id: row.id,
    key: row.key,
    name: row.name,
    isSystem: row.isSystem,
    requiresMfa: row.requiresMfa,
    permissions:
      row.key === OWNER_ROLE_KEY
        ? [...ALL_PERMISSIONS]
        : row.permissions.map(({ permission }) => permission).filter(isPermission),
    userCount: row._count.users,
    discountLimit: {
      percent: row.maxDiscountPercent?.toFixed(2) ?? null,
      amount: row.maxDiscountAmount?.toFixed(2) ?? null,
    },
  };
}

function snapshot(row: RoleRow) {
  return {
    name: row.name,
    requiresMfa: row.requiresMfa,
    permissions: row.permissions.map(({ permission }) => permission).sort(),
  };
}

/** `custom_shift_lead_3fa2`: readable in the audit trail, unique by its suffix. */
function customKey(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 24);
  return ['custom', slug, randomBytes(2).toString('hex')].filter(Boolean).join('_');
}
