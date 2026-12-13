import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type AuthUser,
  type CreatePromotionInput,
  type Promotion,
  type PromotionList,
  type PromotionState,
} from '@bag-erp/shared';
import { rejection } from '../../common/errors/reject.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';

/** The shop's own date today, as YYYY-MM-DD. */
export const shopToday = () => new Date(Date.now() + 6 * 3_600_000).toISOString().slice(0, 10);
const asDate = (day: string) => new Date(`${day}T00:00:00Z`);
const dayOf = (date: Date) => date.toISOString().slice(0, 10);

const SELECT = {
  id: true,
  name: true,
  percent: true,
  startsOn: true,
  endsOn: true,
  endedAt: true,
  createdById: true,
  product: { select: { id: true, name: true } },
  category: { select: { id: true, name: true } },
  location: { select: { id: true, code: true, name: true } },
  _count: { select: { saleLines: true } },
} satisfies Prisma.PromotionSelect;
type Row = Prisma.PromotionGetPayload<{ select: typeof SELECT }>;

export interface ActivePromotion {
  id: string;
  name: string;
  percent: string;
  productId: string | null;
  categoryId: string | null;
}

/**
 * A share off for a while, on a product, a category or everything, at one
 * store or all. The counter applies the best one per item; promotions are
 * not the seller's discount and are not held to their limit.
 */
@Injectable()
export class PromotionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(): Promise<PromotionList> {
    const rows = await this.prisma.promotion.findMany({
      select: SELECT,
      orderBy: [{ startsOn: 'desc' }, { createdAt: 'desc' }],
      take: 200,
    });
    const people = await this.people(rows.map((row) => row.createdById));
    const today = shopToday();
    return { promotions: rows.map((row) => this.present(row, today, people)) };
  }

  /** Running at a store on a day: started, not past its last day, not ended by hand. */
  async activeAt(locationId: string, day = shopToday()): Promise<ActivePromotion[]> {
    const rows = await this.prisma.promotion.findMany({
      where: {
        startsOn: { lte: asDate(day) },
        endsOn: { gte: asDate(day) },
        endedAt: null,
        OR: [{ locationId: null }, { locationId }],
      },
      select: { id: true, name: true, percent: true, productId: true, categoryId: true },
    });
    return rows.map((row) => ({ ...row, percent: row.percent.toFixed(2) }));
  }

  async create(actor: AuthUser, input: CreatePromotionInput): Promise<Promotion> {
    if (input.endsOn < shopToday()) {
      throw rejection(
        HttpStatus.BAD_REQUEST,
        'PROMOTION_IN_PAST',
        'The promotion would already be over',
      );
    }
    const row = await this.prisma.$transaction(async (tx) => {
      const created = await tx.promotion.create({
        data: {
          name: input.name,
          percent: new Prisma.Decimal(input.percent),
          startsOn: asDate(input.startsOn),
          endsOn: asDate(input.endsOn),
          productId: input.productId,
          categoryId: input.categoryId,
          locationId: input.locationId,
          createdById: actor.id,
        },
        select: SELECT,
      });
      await this.audit.record(
        {
          action: 'promotion.create',
          actorUserId: actor.id,
          entityType: 'promotion',
          entityId: created.id,
          locationId: input.locationId ?? undefined,
          after: { ...input },
        },
        tx,
      );
      return created;
    });
    return this.present(row, shopToday(), await this.people([row.createdById]));
  }

  /** Stops it at once; sales already made keep their discount. */
  async end(actor: AuthUser, id: string): Promise<Promotion> {
    const row = await this.prisma.$transaction(async (tx) => {
      const current = await tx.promotion.findUnique({ where: { id }, select: { endedAt: true } });
      if (!current) {
        throw rejection(HttpStatus.NOT_FOUND, 'PROMOTION_NOT_FOUND', 'No such promotion');
      }
      if (current.endedAt) {
        throw rejection(HttpStatus.CONFLICT, 'PROMOTION_ENDED', 'This promotion has already ended');
      }
      const ended = await tx.promotion.update({
        where: { id },
        data: { endedAt: new Date() },
        select: SELECT,
      });
      await this.audit.record(
        { action: 'promotion.end', actorUserId: actor.id, entityType: 'promotion', entityId: id },
        tx,
      );
      return ended;
    });
    return this.present(row, shopToday(), await this.people([row.createdById]));
  }

  private present(
    row: Row,
    today: string,
    people: Map<string, { id: string; fullName: string }>,
  ): Promotion {
    const startsOn = dayOf(row.startsOn);
    const endsOn = dayOf(row.endsOn);
    const state: PromotionState =
      row.endedAt || endsOn < today ? 'ended' : startsOn > today ? 'upcoming' : 'running';
    return {
      id: row.id,
      name: row.name,
      percent: row.percent.toFixed(2),
      startsOn,
      endsOn,
      product: row.product,
      category: row.category,
      location: row.location,
      state,
      endedAt: row.endedAt?.toISOString() ?? null,
      createdBy: people.get(row.createdById) ?? null,
      used: row._count.saleLines,
    };
  }

  private async people(ids: string[]) {
    const rows = await this.prisma.user.findMany({
      where: { id: { in: [...new Set(ids)] } },
      select: { id: true, fullName: true },
    });
    return new Map(rows.map((row) => [row.id, row]));
  }
}
