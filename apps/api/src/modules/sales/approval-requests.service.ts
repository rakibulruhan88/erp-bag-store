import { HttpStatus, Injectable } from '@nestjs/common';
import {
  APPROVAL_MINUTES,
  approvalSummarySchema,
  daysSince,
  discountWithinLimit,
  hasPermission,
  isLateReturn,
  locationsWithPermission,
  PERMISSIONS,
  variantLabel,
  type ApprovalNeed,
  type ApprovalRequest,
  type ApprovalRequestList,
  type ApprovalSummary,
  type AuthUser,
  type CreateSaleInput,
  type CreateSaleReturnInput,
  type DecideApprovalInput,
  type Permission,
} from '@bag-erp/shared';
import { rejection } from '../../common/errors/reject.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { assertAt } from '../inventory/stock-scope.js';
import { SettingsService } from '../settings/settings.service.js';
import { returnFingerprint, saleFingerprint } from './approval-fingerprint.js';
import { discountLimitAt } from './discount-limits.js';
import { SalesService } from './sales.service.js';

const WINDOW_MS = APPROVAL_MINUTES * 60_000;

/** The permission an approver needs at the store for each kind of need. */
const NEED_PERMISSION: Record<ApprovalNeed, Permission> = {
  DISCOUNT: PERMISSIONS.DISCOUNT_GIVE,
  BELOW_FLOOR: PERMISSIONS.DISCOUNT_GIVE,
  CREDIT_OVER_LIMIT: PERMISSIONS.CREDIT_OVER_LIMIT,
  LATE_RETURN: PERMISSIONS.SALE_RETURN_LATE,
};
const APPROVER_PERMISSIONS = [...new Set(Object.values(NEED_PERMISSION))];

const SELECT = {
  id: true,
  kind: true,
  status: true,
  summary: true,
  note: true,
  createdAt: true,
  decidedAt: true,
  requestedById: true,
  location: { select: { id: true, code: true, name: true } },
  requestedBy: { select: { id: true, fullName: true } },
  decidedBy: { select: { id: true, fullName: true } },
} satisfies Prisma.ApprovalRequestSelect;
type Row = Prisma.ApprovalRequestGetPayload<{ select: typeof SELECT }>;

const notFound = () =>
  rejection(HttpStatus.NOT_FOUND, 'APPROVAL_REQUEST_INVALID', 'No such approval request');

/**
 * A counter asks a manager who is elsewhere to approve one exact cart or
 * return. The manager sees what it is for, as the server worked it out, and
 * approves or declines; the counter then completes it with the request's id
 * (`ApprovalsService` checks and uses it up). Nothing here moves stock or
 * money.
 */
@Injectable()
export class ApprovalRequestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly sales: SalesService,
    private readonly settings: SettingsService,
  ) {}

  async requestSale(actor: AuthUser, input: CreateSaleInput): Promise<ApprovalRequest> {
    assertAt(actor, PERMISSIONS.SALE_CREATE, input.locationId);
    const assessment = await this.sales.assess(actor, input);
    if (assessment.needs.length === 0 || !assessment.figures) {
      throw rejection(HttpStatus.BAD_REQUEST, 'APPROVAL_NOT_NEEDED', 'Nothing here needs approval');
    }
    const [variants, customer] = await Promise.all([
      this.prisma.productVariant.findMany({
        where: { id: { in: input.lines.map((line) => line.variantId) } },
        select: { id: true, ...LABEL_SELECT },
      }),
      input.customerId
        ? this.prisma.customer.findUnique({
            where: { id: input.customerId },
            select: { code: true, name: true },
          })
        : null,
    ]);
    const byId = new Map(variants.map((variant) => [variant.id, variant]));
    const summary: ApprovalSummary = {
      needs: assessment.needs,
      lines: input.lines.map((line, index) => ({
        name: nameOf(byId.get(line.variantId)),
        quantity: line.quantity,
        unitPrice: assessment.unitPrices[index] ?? null,
      })),
      customer: customer ?? null,
      gross: assessment.figures.gross,
      afterPromo: assessment.figures.afterPromo,
      discount: assessment.figures.discount,
      total: assessment.figures.total,
      credit: assessment.credit,
      creditLimit: assessment.creditLimit,
      owed: assessment.owed,
      saleNumber: null,
      saleAgeDays: null,
      reason: null,
    };
    return this.open(actor, 'SALE', input.locationId, saleFingerprint(input), summary);
  }

  async requestReturn(actor: AuthUser, input: CreateSaleReturnInput): Promise<ApprovalRequest> {
    assertAt(actor, PERMISSIONS.SALE_RETURN, input.locationId);
    const sale = await this.prisma.sale.findUnique({
      where: { id: input.saleId },
      select: {
        number: true,
        createdAt: true,
        customer: { select: { code: true, name: true } },
        lines: { select: { id: true, variant: { select: LABEL_SELECT } } },
      },
    });
    if (!sale) {
      throw rejection(HttpStatus.NOT_FOUND, 'SALE_NOT_FOUND', 'No such sale');
    }
    const { returnDays } = await this.settings.salesSettings();
    const now = new Date();
    if (
      !isLateReturn(sale.createdAt, now, returnDays) ||
      hasPermission(actor, PERMISSIONS.SALE_RETURN_LATE, input.locationId)
    ) {
      throw rejection(HttpStatus.BAD_REQUEST, 'APPROVAL_NOT_NEEDED', 'Nothing here needs approval');
    }
    if (!input.reason) {
      throw rejection(
        HttpStatus.BAD_REQUEST,
        'RETURN_REASON_REQUIRED',
        'A return after the days allowed needs a reason',
      );
    }
    const lineOf = new Map(sale.lines.map((line) => [line.id, line]));
    const summary: ApprovalSummary = {
      needs: ['LATE_RETURN'],
      lines: input.lines.map((line) => ({
        name: nameOf(lineOf.get(line.saleLineId)?.variant),
        quantity: line.quantity,
        unitPrice: null,
      })),
      customer: sale.customer ?? null,
      gross: null,
      afterPromo: null,
      discount: null,
      total: null,
      credit: null,
      creditLimit: null,
      owed: null,
      saleNumber: sale.number,
      saleAgeDays: daysSince(sale.createdAt, now),
      reason: input.reason,
    };
    return this.open(actor, 'RETURN', input.locationId, returnFingerprint(input), summary);
  }

  /** Requests waiting for this person: at stores where they may approve, asked by others. */
  async pending(actor: AuthUser): Promise<ApprovalRequestList> {
    const places = APPROVER_PERMISSIONS.map((permission) =>
      locationsWithPermission(actor, permission),
    );
    if (places.every((where) => Array.isArray(where) && where.length === 0)) {
      return { items: [] };
    }
    const everywhere = places.some((where) => where === 'all');
    const ids = [...new Set(places.flatMap((where) => (where === 'all' ? [] : where)))];
    const rows = await this.prisma.approvalRequest.findMany({
      where: {
        status: 'PENDING',
        createdAt: { gt: new Date(Date.now() - WINDOW_MS) },
        requestedById: { not: actor.id },
        ...(everywhere ? {} : { locationId: { in: ids } }),
      },
      orderBy: { createdAt: 'asc' },
      take: 50,
      select: SELECT,
    });
    const allowed = await Promise.all(rows.map((row) => this.mayDecide(actor, row)));
    return { items: rows.filter((_, index) => allowed[index]).map((row) => present(row)) };
  }

  async get(actor: AuthUser, id: string): Promise<ApprovalRequest> {
    const row = await this.prisma.approvalRequest.findUnique({ where: { id }, select: SELECT });
    if (!row || (row.requestedById !== actor.id && !(await this.mayDecide(actor, row)))) {
      throw notFound();
    }
    return present(row);
  }

  async decide(actor: AuthUser, id: string, input: DecideApprovalInput): Promise<ApprovalRequest> {
    await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM approval_requests WHERE id = ${id}::uuid FOR UPDATE`;
      const row = locked.length
        ? await tx.approvalRequest.findUnique({ where: { id }, select: SELECT })
        : null;
      if (!row || row.requestedById === actor.id || !(await this.mayDecide(actor, row))) {
        throw notFound();
      }
      if (row.status !== 'PENDING' || row.createdAt.getTime() + WINDOW_MS < Date.now()) {
        throw rejection(
          HttpStatus.CONFLICT,
          'APPROVAL_REQUEST_CLOSED',
          'This request was already decided, cancelled or has expired',
        );
      }
      await tx.approvalRequest.update({
        where: { id },
        data: {
          status: input.approve ? 'APPROVED' : 'DECLINED',
          decidedById: actor.id,
          decidedAt: new Date(),
          note: input.note,
        },
      });
      await this.audit.record(
        {
          action: input.approve ? 'approval.approve' : 'approval.decline',
          actorUserId: actor.id,
          entityType: 'approval_request',
          entityId: id,
          locationId: row.location.id,
          after: { kind: row.kind, needs: summaryOf(row).needs, note: input.note },
        },
        tx,
      );
    });
    return this.get(actor, id);
  }

  /** The counter no longer needs it: the cart changed, or the customer left. */
  async cancel(actor: AuthUser, id: string): Promise<ApprovalRequest> {
    const changed = await this.prisma.approvalRequest.updateMany({
      where: { id, requestedById: actor.id, status: { in: ['PENDING', 'APPROVED'] } },
      data: { status: 'CANCELLED' },
    });
    if (changed.count === 0) {
      throw rejection(
        HttpStatus.CONFLICT,
        'APPROVAL_REQUEST_CLOSED',
        'This request was already decided, cancelled or has expired',
      );
    }
    return this.get(actor, id);
  }

  private async open(
    actor: AuthUser,
    kind: 'SALE' | 'RETURN',
    locationId: string,
    fingerprint: string,
    summary: ApprovalSummary,
  ): Promise<ApprovalRequest> {
    const id = await this.prisma.$transaction(async (tx) => {
      // A counter waits on one request at a time: asking again replaces it.
      await tx.approvalRequest.updateMany({
        where: { requestedById: actor.id, status: 'PENDING' },
        data: { status: 'CANCELLED' },
      });
      const created = await tx.approvalRequest.create({
        data: { kind, locationId, requestedById: actor.id, fingerprint, summary },
        select: { id: true },
      });
      await this.audit.record(
        {
          action: 'approval.request',
          actorUserId: actor.id,
          entityType: 'approval_request',
          entityId: created.id,
          locationId,
          after: { kind, needs: summary.needs, total: summary.total },
        },
        tx,
      );
      return created.id;
    });
    return this.get(actor, id);
  }

  /**
   * Holds every permission the request's needs call for at its store, and
   * for a discount, a limit of their own that covers it: the same test a
   * PIN at the counter passes.
   */
  private async mayDecide(actor: AuthUser, row: Row): Promise<boolean> {
    const summary = summaryOf(row);
    if (
      !summary.needs.every((need) => hasPermission(actor, NEED_PERMISSION[need], row.location.id))
    ) {
      return false;
    }
    if (!summary.needs.includes('DISCOUNT') && !summary.needs.includes('BELOW_FLOOR')) {
      return true;
    }
    const limit = await discountLimitAt(this.prisma, actor, row.location.id);
    return discountWithinLimit(summary.afterPromo ?? '0', summary.discount ?? '0', limit);
  }
}

const OPTION = { select: { name: true } } as const;
const LABEL_SELECT = {
  color: OPTION,
  size: OPTION,
  material: OPTION,
  product: { select: { name: true } },
} as const;

function nameOf(
  variant:
    | {
        color: { name: string } | null;
        size: { name: string } | null;
        material: { name: string } | null;
        product: { name: string };
      }
    | undefined,
): string {
  if (!variant) {
    return '—';
  }
  const label = variantLabel(variant);
  return label ? `${variant.product.name} · ${label}` : variant.product.name;
}

function summaryOf(row: Row): ApprovalSummary {
  return approvalSummarySchema.parse(row.summary);
}

function present(row: Row): ApprovalRequest {
  const now = Date.now();
  const deadline =
    row.status === 'APPROVED' && row.decidedAt
      ? row.decidedAt.getTime() + WINDOW_MS
      : row.createdAt.getTime() + WINDOW_MS;
  const expired = (row.status === 'PENDING' || row.status === 'APPROVED') && deadline < now;
  return {
    id: row.id,
    kind: row.kind,
    status: expired ? 'EXPIRED' : row.status,
    location: row.location,
    requestedBy: row.requestedBy,
    summary: summaryOf(row),
    decidedBy: row.decidedBy,
    decidedAt: row.decidedAt?.toISOString() ?? null,
    note: row.note,
    createdAt: row.createdAt.toISOString(),
    expiresAt: new Date(deadline).toISOString(),
  };
}
