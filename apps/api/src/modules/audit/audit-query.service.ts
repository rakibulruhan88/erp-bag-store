import { HttpStatus, Injectable } from '@nestjs/common';
import {
  AUDIT_EXPORT_LIMIT,
  hasGlobalPermission,
  PERMISSIONS,
  type AuditExportQuery,
  toOffset,
  toPage,
  type AuditListQuery,
  type AuditPage,
  type AuthUser,
} from '@bag-erp/shared';
import { rejection } from '../../common/errors/reject.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from './audit.service.js';

/** The business runs on Bangladesh time, which has no daylight saving. */
const BUSINESS_UTC_OFFSET = '+06:00';
const DAY_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class AuditQueryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(actor: AuthUser, query: AuditListQuery): Promise<AuditPage> {
    const where = this.whereOf(actor, query);

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where,
        orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
        ...toOffset(query),
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    const actorIds = [
      ...new Set(rows.flatMap((row) => (row.actorUserId ? [row.actorUserId] : []))),
    ];
    const actors = new Map(
      (
        await this.prisma.user.findMany({
          where: { id: { in: actorIds } },
          select: { id: true, username: true, fullName: true },
        })
      ).map((user) => [user.id, user]),
    );

    return toPage(
      rows.map((row) => ({
        id: row.id,
        occurredAt: row.occurredAt.toISOString(),
        action: row.action,
        actor: (row.actorUserId && actors.get(row.actorUserId)) || null,
        entityType: row.entityType,
        entityId: row.entityId,
        before: row.before,
        after: row.after,
        ip: row.ip,
        userAgent: row.userAgent,
        requestId: row.requestId,
      })),
      total,
      query,
    );
  }

  /**
   * The trail as CSV, newest first, with the same filters as the list: for
   * an accountant or an auditor. Taking a copy is itself recorded.
   */
  async csv(actor: AuthUser, query: AuditExportQuery): Promise<{ file: Buffer; fileName: string }> {
    const where = this.whereOf(actor, query);
    const rows = await this.prisma.auditLog.findMany({
      where,
      orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
      take: AUDIT_EXPORT_LIMIT,
    });
    const actorIds = [
      ...new Set(rows.flatMap((row) => (row.actorUserId ? [row.actorUserId] : []))),
    ];
    const actors = new Map(
      (
        await this.prisma.user.findMany({
          where: { id: { in: actorIds } },
          select: { id: true, username: true, fullName: true },
        })
      ).map((user) => [user.id, user]),
    );
    const shopTime = (at: Date) =>
      new Date(at.getTime() + 6 * 3_600_000).toISOString().replace('T', ' ').slice(0, 19);
    const json = (value: unknown) =>
      value === null || value === undefined ? '' : JSON.stringify(value);
    const lines = [
      [
        'Time (Dhaka)',
        'Action',
        'Username',
        'Name',
        'Entity',
        'Entity id',
        'Before',
        'After',
        'IP',
      ],
      ...rows.map((row) => {
        const who = row.actorUserId ? actors.get(row.actorUserId) : undefined;
        return [
          shopTime(row.occurredAt),
          row.action,
          who?.username ?? '',
          who?.fullName ?? '',
          row.entityType ?? '',
          row.entityId ?? '',
          json(row.before),
          json(row.after),
          row.ip ?? '',
        ];
      }),
    ].map((cells) => cells.map(csvCell).join(','));
    await this.audit.record({
      action: 'audit.export',
      actorUserId: actor.id,
      after: { rows: rows.length, filters: { ...query } },
    });
    const stamp = new Date(Date.now() + 6 * 3_600_000).toISOString().slice(0, 10);
    // A byte-order mark so Excel reads the Bangla text as UTF-8.
    return {
      file: Buffer.from(`\uFEFF${lines.join('\r\n')}\r\n`, 'utf8'),
      fileName: `audit-log-${stamp}.csv`,
    };
  }

  /** The trail covers every location, so reading it needs authority over all. */
  private whereOf(actor: AuthUser, query: AuditExportQuery): Prisma.AuditLogWhereInput {
    if (!hasGlobalPermission(actor, PERMISSIONS.AUDIT_VIEW)) {
      throw rejection(HttpStatus.FORBIDDEN, 'PERMISSION_DENIED', 'You do not have permission');
    }
    const from = query.from ? startOfDay(query.from) : undefined;
    // `to` is inclusive: everything before the start of the next day.
    const before = query.to ? new Date(startOfDay(query.to).getTime() + DAY_MS) : undefined;
    return {
      ...(query.action
        ? { action: query.action.endsWith('.') ? { startsWith: query.action } : query.action }
        : {}),
      ...(query.actorUserId ? { actorUserId: query.actorUserId } : {}),
      ...(from || before ? { occurredAt: { gte: from, lt: before } } : {}),
    };
  }
}

/**
 * A CSV cell: quoted, inner quotes doubled, and a leading = + - @ (or tab and
 * carriage return) made harmless so a spreadsheet never runs it as a formula.
 */
export function csvCell(value: string | null | undefined): string {
  const text = value ?? '';
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

function startOfDay(day: string): Date {
  return new Date(`${day}T00:00:00${BUSINESS_UTC_OFFSET}`);
}
