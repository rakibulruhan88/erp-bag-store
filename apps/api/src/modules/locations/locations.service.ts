import { HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import {
  locationMarkSchema,
  type AuthUser,
  type CreateLocationInput,
  type ManagedLocation,
  type UpdateLocationInput,
  type LocationInfo,
  type LocationMark,
  type LocationMarks,
} from '@bag-erp/shared';
import { rejection } from '../../common/errors/reject.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';

const SELECT = { id: true, code: true, name: true, type: true, markColor: true } as const;

/** Every record that points at a place: any of them means it was used. */
const USAGE = {
  userRoles: true,
  stockLevels: true,
  stockMovements: true,
  stockAdjustments: true,
  stockCounts: true,
  purchaseOrders: true,
  goodsReceipts: true,
  purchaseReturns: true,
  productions: true,
  dataTransfers: true,
  shifts: true,
  collections: true,
  promotions: true,
  sales: true,
  saleReturns: true,
  approvalRequests: true,
  transfersOut: true,
  transfersIn: true,
} satisfies Prisma.LocationCountOutputTypeSelect;

const MANAGED_SELECT = {
  ...SELECT,
  isActive: true,
  phone: true,
  address: true,
  _count: { select: USAGE },
} as const;

type ManagedRow = Prisma.LocationGetPayload<{ select: typeof MANAGED_SELECT }>;

const toManaged = (row: ManagedRow): ManagedLocation => ({
  ...toInfo(row),
  isActive: row.isActive,
  phone: row.phone ?? '',
  address: row.address ?? '',
  used: Object.values(row._count).some((count) => count > 0),
});

/** Empty text is stored as no value: the business's own contact is used then. */
const orNull = (value: string): string | null => value || null;

const notFound = () => new NotFoundException('No such place');

/** The business always has its head office: it can be renamed, not closed or deleted. */
const headOffice = () =>
  rejection(
    HttpStatus.CONFLICT,
    'LOCATION_IS_HEAD_OFFICE',
    'The head office cannot be closed or deleted',
  );

/** A stored colour the code no longer knows reads as none. */
const markOf = (value: string | null): LocationMark | null =>
  locationMarkSchema.safeParse(value).data ?? null;

const toInfo = (row: {
  id: string;
  code: string;
  name: string;
  type: LocationInfo['type'];
  markColor: string | null;
}): LocationInfo => ({
  id: row.id,
  code: row.code,
  name: row.name,
  type: row.type,
  mark: markOf(row.markColor),
});

@Injectable()
export class LocationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(): Promise<LocationInfo[]> {
    const rows = await this.prisma.location.findMany({
      where: { isActive: true },
      select: SELECT,
      orderBy: [{ type: 'asc' }, { code: 'asc' }],
    });
    return rows.map(toInfo);
  }

  /** Only places that have a colour; the rest show no dot. */
  async marks(): Promise<LocationMarks> {
    const rows = await this.prisma.location.findMany({
      where: { markColor: { not: null } },
      select: { id: true, markColor: true },
    });
    return {
      marks: rows.flatMap((row) => {
        const mark = markOf(row.markColor);
        return mark ? [{ locationId: row.id, mark }] : [];
      }),
    };
  }

  async setMark(actor: AuthUser, id: string, mark: LocationMark | null): Promise<LocationInfo> {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.location.findUnique({ where: { id }, select: SELECT });
      if (!before) {
        throw new NotFoundException('No such place');
      }
      const after = await tx.location.update({
        where: { id },
        data: { markColor: mark },
        select: SELECT,
      });
      await this.audit.record(
        {
          action: 'location.mark',
          actorUserId: actor.id,
          entityType: 'location',
          entityId: id,
          before: { mark: markOf(before.markColor) },
          after: { mark },
        },
        tx,
      );
      return toInfo(after);
    });
  }

  /** Every place, closed ones too, with what the settings page needs. */
  async manageable(): Promise<ManagedLocation[]> {
    const rows = await this.prisma.location.findMany({
      select: MANAGED_SELECT,
      orderBy: [{ isActive: 'desc' }, { type: 'asc' }, { code: 'asc' }],
    });
    return rows.map(toManaged);
  }

  async create(actor: AuthUser, input: CreateLocationInput): Promise<ManagedLocation> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const row = await tx.location.create({
          data: {
            code: input.code,
            name: input.name,
            type: input.type,
            markColor: input.mark,
            phone: orNull(input.phone),
            address: orNull(input.address),
          },
          select: MANAGED_SELECT,
        });
        await this.audit.record(
          {
            action: 'location.create',
            actorUserId: actor.id,
            entityType: 'location',
            entityId: row.id,
            after: { code: row.code, name: row.name, type: row.type },
          },
          tx,
        );
        return toManaged(row);
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw rejection(
          HttpStatus.CONFLICT,
          'LOCATION_CODE_TAKEN',
          'Another place already has this code',
        );
      }
      throw error;
    }
  }

  async update(actor: AuthUser, id: string, input: UpdateLocationInput): Promise<ManagedLocation> {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.location.findUnique({ where: { id }, select: MANAGED_SELECT });
      if (!before) {
        throw notFound();
      }
      const after = await tx.location.update({
        where: { id },
        data: {
          name: input.name,
          markColor: input.mark,
          phone: orNull(input.phone),
          address: orNull(input.address),
        },
        select: MANAGED_SELECT,
      });
      await this.audit.record(
        {
          action: 'location.update',
          actorUserId: actor.id,
          entityType: 'location',
          entityId: id,
          before: {
            name: before.name,
            mark: markOf(before.markColor),
            phone: before.phone,
            address: before.address,
          },
          after: {
            name: after.name,
            mark: markOf(after.markColor),
            phone: after.phone,
            address: after.address,
          },
        },
        tx,
      );
      return toManaged(after);
    });
  }

  /**
   * No new work happens at a closed place; its history stays in every report.
   * Refused while it still holds stock, has an open shift, has transfers on
   * the way, has staff working there, or has an open count or a correction
   * waiting for approval: each must be dealt with first.
   */
  async close(actor: AuthUser, id: string): Promise<ManagedLocation> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM locations WHERE id = ${id}::uuid FOR UPDATE`;
      const row = await tx.location.findUnique({
        where: { id },
        select: { isActive: true, type: true },
      });
      if (!row) {
        throw notFound();
      }
      if (row.type === 'HEAD_OFFICE') {
        throw headOffice();
      }
      if (row.isActive) {
        await this.assertNothingOpen(tx, id);
        await tx.location.update({ where: { id }, data: { isActive: false } });
        await this.audit.record(
          {
            action: 'location.close',
            actorUserId: actor.id,
            entityType: 'location',
            entityId: id,
          },
          tx,
        );
      }
      return toManaged(
        await tx.location.findUniqueOrThrow({ where: { id }, select: MANAGED_SELECT }),
      );
    });
  }

  async reopen(actor: AuthUser, id: string): Promise<ManagedLocation> {
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.location.findUnique({ where: { id }, select: { isActive: true } });
      if (!row) {
        throw notFound();
      }
      if (!row.isActive) {
        await tx.location.update({ where: { id }, data: { isActive: true } });
        await this.audit.record(
          {
            action: 'location.reopen',
            actorUserId: actor.id,
            entityType: 'location',
            entityId: id,
          },
          tx,
        );
      }
      return toManaged(
        await tx.location.findUniqueOrThrow({ where: { id }, select: MANAGED_SELECT }),
      );
    });
  }

  /** Only a place nothing has ever happened at, such as one added by mistake. */
  async remove(actor: AuthUser, id: string): Promise<void> {
    const inUse = () =>
      rejection(
        HttpStatus.CONFLICT,
        'LOCATION_IN_USE',
        'Work has been done at this place; close it instead',
      );
    try {
      await this.prisma.$transaction(async (tx) => {
        const row = await tx.location.findUnique({ where: { id }, select: MANAGED_SELECT });
        if (!row) {
          throw notFound();
        }
        if (row.type === 'HEAD_OFFICE') {
          throw headOffice();
        }
        if (toManaged(row).used) {
          throw inUse();
        }
        await tx.location.delete({ where: { id } });
        await this.audit.record(
          {
            action: 'location.delete',
            actorUserId: actor.id,
            entityType: 'location',
            entityId: id,
            before: { code: row.code, name: row.name, type: row.type },
          },
          tx,
        );
      });
    } catch (error) {
      // Something pointed at it after all (a record added meanwhile).
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
        throw inUse();
      }
      throw error;
    }
  }

  private async assertNothingOpen(tx: Prisma.TransactionClient, id: string): Promise<void> {
    const refuse = (reason: string, message: string) =>
      rejection(HttpStatus.CONFLICT, reason, message);

    const [stock, shifts, transfers, staff, counts, corrections] = await Promise.all([
      tx.stockLevel.count({ where: { locationId: id, qtyOnHand: { not: 0 } } }),
      tx.registerSession.count({ where: { locationId: id, status: 'OPEN' } }),
      tx.stockTransfer.count({
        where: {
          OR: [{ fromLocationId: id }, { toLocationId: id }],
          status: { in: ['REQUESTED', 'APPROVED', 'DISPATCHED'] },
        },
      }),
      tx.userRole.count({ where: { locationId: id, user: { isActive: true } } }),
      tx.stockCount.count({ where: { locationId: id, status: 'OPEN' } }),
      tx.stockAdjustment.count({ where: { locationId: id, status: 'PENDING' } }),
    ]);
    if (stock > 0) {
      throw refuse('LOCATION_HAS_STOCK', 'Move or write off its stock first');
    }
    if (shifts > 0) {
      throw refuse('LOCATION_HAS_OPEN_SHIFT', 'A shift is still open there');
    }
    if (transfers > 0) {
      throw refuse('LOCATION_HAS_OPEN_TRANSFERS', 'Transfers to or from it are not finished');
    }
    if (staff > 0) {
      throw refuse('LOCATION_HAS_STAFF', 'Move its staff to another place first');
    }
    if (counts + corrections > 0) {
      throw refuse('LOCATION_HAS_OPEN_WORK', 'A stock count or a correction is still open there');
    }
  }
}
