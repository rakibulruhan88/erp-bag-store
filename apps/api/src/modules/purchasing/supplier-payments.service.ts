import { HttpStatus, Injectable } from '@nestjs/common';
import {
  toOffset,
  toPage,
  type AuthUser,
  type CreateSupplierPaymentInput,
  type SupplierPayment,
  type SupplierPaymentPage,
  type SupplierPaymentQuery,
  type VoidInput,
  shopToday,
} from '@bag-erp/shared';
import { rejection } from '../../common/errors/reject.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { CountersService } from '../catalog/counters.service.js';
import { dateOf, dayOf, money } from './purchasing-scope.js';
import { SupplierLedger } from './supplier-ledger.js';

const SELECT = {
  id: true,
  number: true,
  amount: true,
  method: true,
  reference: true,
  paidOn: true,
  note: true,
  status: true,
  createdAt: true,
  voidedAt: true,
  voidReason: true,
  supplier: { select: { id: true, code: true, name: true } },
  receipt: { select: { id: true, number: true } },
  createdById: true,
  voidedById: true,
} satisfies Prisma.SupplierPaymentSelect;
type Row = Prisma.SupplierPaymentGetPayload<{ select: typeof SELECT }>;

const notFound = () => rejection(HttpStatus.NOT_FOUND, 'PAYMENT_NOT_FOUND', 'No such payment');

/** Money paid to suppliers. A payment is never changed: a mistake is voided and paid again. */
@Injectable()
export class SupplierPaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly counters: CountersService,
    private readonly ledger: SupplierLedger,
  ) {}

  async list(query: SupplierPaymentQuery): Promise<SupplierPaymentPage> {
    const where: Prisma.SupplierPaymentWhereInput = query.supplierId
      ? { supplierId: query.supplierId }
      : {};
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.supplierPayment.findMany({
        where,
        select: SELECT,
        orderBy: [{ paidOn: 'desc' }, { createdAt: 'desc' }],
        ...toOffset(query),
      }),
      this.prisma.supplierPayment.count({ where }),
    ]);
    const people = await this.people(
      rows.flatMap((row) => [row.createdById, row.voidedById ?? []].flat()),
    );
    return toPage(
      rows.map((row) => this.present(row, people)),
      total,
      query,
    );
  }

  async get(id: string): Promise<SupplierPayment> {
    const row = await this.prisma.supplierPayment.findUnique({
      where: { id },
      select: SELECT,
    });
    if (!row) {
      throw notFound();
    }
    const people = await this.people([row.createdById, row.voidedById ?? []].flat());
    return this.present(row, people);
  }

  async create(actor: AuthUser, input: CreateSupplierPaymentInput): Promise<SupplierPayment> {
    assertNotFuture(input.paidOn);
    const supplier = await this.prisma.supplier.findUnique({
      where: { id: input.supplierId },
      select: { id: true },
    });
    if (!supplier) {
      throw rejection(HttpStatus.BAD_REQUEST, 'SUPPLIER_NOT_FOUND', 'No such supplier');
    }
    const id = await this.prisma.$transaction((tx) =>
      this.record(tx, actor, { ...input, receiptId: null }),
    );
    return this.get(id);
  }

  /** Writes a payment and its ledger entry in the caller's transaction. */
  async record(
    tx: Prisma.TransactionClient,
    actor: AuthUser,
    input: CreateSupplierPaymentInput & { receiptId: string | null },
  ): Promise<string> {
    const number = `SPY-${String(await this.counters.next('supplier_payment', tx)).padStart(5, '0')}`;
    const amount = new Prisma.Decimal(input.amount);
    const created = await tx.supplierPayment.create({
      data: {
        number,
        supplierId: input.supplierId,
        receiptId: input.receiptId,
        amount,
        method: input.method,
        reference: input.reference,
        paidOn: dateOf(input.paidOn),
        note: input.note,
        createdById: actor.id,
      },
      select: { id: true },
    });
    await this.ledger.post(tx, {
      supplierId: input.supplierId,
      kind: 'PAYMENT',
      amount: amount.neg(),
      paymentId: created.id,
      receiptId: input.receiptId,
      actorId: actor.id,
    });
    await this.audit.record(
      {
        action: 'supplier.payment',
        actorUserId: actor.id,
        entityType: 'supplier_payment',
        entityId: created.id,
        after: { number, supplierId: input.supplierId, amount: input.amount, method: input.method },
      },
      tx,
    );
    return created.id;
  }

  async void(actor: AuthUser, id: string, input: VoidInput): Promise<SupplierPayment> {
    await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ status: string }>>`
        SELECT status::text FROM supplier_payments WHERE id = ${id}::uuid FOR UPDATE`;
      if (locked.length === 0) {
        throw notFound();
      }
      if (locked[0]?.status !== 'POSTED') {
        throw rejection(HttpStatus.CONFLICT, 'ALREADY_VOIDED', 'This payment was already voided');
      }
      const payment = await tx.supplierPayment.update({
        where: { id },
        data: {
          status: 'VOIDED',
          voidedById: actor.id,
          voidedAt: new Date(),
          voidReason: input.reason,
        },
        select: { supplierId: true, amount: true, number: true, receiptId: true },
      });
      await this.ledger.post(tx, {
        supplierId: payment.supplierId,
        kind: 'PAYMENT_VOID',
        amount: payment.amount,
        paymentId: id,
        receiptId: payment.receiptId,
        note: input.reason,
        actorId: actor.id,
      });
      await this.audit.record(
        {
          action: 'supplier.payment_void',
          actorUserId: actor.id,
          entityType: 'supplier_payment',
          entityId: id,
          after: { number: payment.number, reason: input.reason },
        },
        tx,
      );
    });
    return this.get(id);
  }

  private present(
    row: Row,
    people: Map<string, { id: string; fullName: string }>,
  ): SupplierPayment {
    return {
      id: row.id,
      number: row.number,
      supplier: row.supplier,
      amount: money(row.amount),
      method: row.method,
      reference: row.reference,
      paidOn: dayOf(row.paidOn),
      note: row.note,
      status: row.status,
      receipt: row.receipt,
      createdBy: people.get(row.createdById) ?? null,
      createdAt: row.createdAt.toISOString(),
      voidedBy: (row.voidedById && people.get(row.voidedById)) || null,
      voidedAt: row.voidedAt?.toISOString() ?? null,
      voidReason: row.voidReason,
    };
  }

  private async people(ids: string[]): Promise<Map<string, { id: string; fullName: string }>> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.user.findMany({
      where: { id: { in: unique } },
      select: { id: true, fullName: true },
    });
    return new Map(rows.map((row) => [row.id, row]));
  }
}

/**
 * A payment or bill cannot be dated after today, counted in the shop's own
 * calendar (UTC+6): just after midnight in Dhaka it is still yesterday in UTC.
 */
export function assertNotFuture(day: string, now: Date = new Date()): void {
  if (day > shopToday(now)) {
    throw rejection(HttpStatus.BAD_REQUEST, 'DATE_IN_FUTURE', 'The date cannot be in the future');
  }
}
