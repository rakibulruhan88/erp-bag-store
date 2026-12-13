import { Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';

type Kind =
  'OPENING' | 'BILL' | 'PAYMENT' | 'RETURN' | 'BILL_VOID' | 'PAYMENT_VOID' | 'RETURN_VOID';

export interface SupplierMoney {
  balance: Prisma.Decimal;
  overdue: Prisma.Decimal;
  lastBillAt: Date | null;
}

/**
 * The one way what is owed to a supplier changes: an entry in their ledger,
 * written in the caller's transaction with the document it belongs to.
 */
@Injectable()
export class SupplierLedger {
  constructor(private readonly prisma: PrismaService) {}

  async post(
    tx: Prisma.TransactionClient,
    entry: {
      supplierId: string;
      kind: Kind;
      amount: Prisma.Decimal;
      dueAt?: Date | null;
      receiptId?: string | null;
      paymentId?: string | null;
      returnId?: string | null;
      note?: string | null;
      actorId: string;
    },
  ): Promise<void> {
    // A free bill owes nothing; an entry of zero would say nothing.
    if (entry.amount.isZero()) {
      return;
    }
    await tx.supplierLedgerEntry.create({
      data: {
        supplierId: entry.supplierId,
        kind: entry.kind,
        amount: entry.amount,
        dueAt: entry.dueAt ?? null,
        receiptId: entry.receiptId ?? null,
        paymentId: entry.paymentId ?? null,
        returnId: entry.returnId ?? null,
        note: entry.note ?? null,
        createdById: entry.actorId,
      },
    });
  }

  /**
   * Balance and overdue amount of each supplier. Payments and returns pay
   * off the oldest bills first, so what is overdue is what is due by now less
   * everything paid, never below zero.
   */
  async money(supplierIds: string[]): Promise<Map<string, SupplierMoney>> {
    if (supplierIds.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.$queryRaw<
      Array<{
        supplier_id: string;
        balance: Prisma.Decimal;
        overdue: Prisma.Decimal;
        last_bill_at: Date | null;
      }>
    >`
      SELECT supplier_id::text,
        sum(amount) AS balance,
        greatest(0,
          coalesce(sum(amount) FILTER (
            WHERE kind IN ('OPENING', 'BILL', 'BILL_VOID') AND due_at <= now()), 0)
          + coalesce(sum(amount) FILTER (
            WHERE kind IN ('PAYMENT', 'PAYMENT_VOID', 'RETURN', 'RETURN_VOID')), 0)
        ) AS overdue,
        max(created_at) FILTER (WHERE kind = 'BILL') AS last_bill_at
      FROM supplier_ledger_entries
      WHERE supplier_id IN (${Prisma.join(supplierIds.map((id) => Prisma.sql`${id}::uuid`))})
      GROUP BY supplier_id`;
    return new Map(
      rows.map((row) => [
        row.supplier_id,
        {
          balance: new Prisma.Decimal(row.balance),
          overdue: new Prisma.Decimal(row.overdue),
          lastBillAt: row.last_bill_at,
        },
      ]),
    );
  }

  /** Suppliers with something past due, for the "overdue" filter. */
  async overdueSupplierIds(): Promise<string[]> {
    const rows = await this.prisma.$queryRaw<Array<{ supplier_id: string }>>`
      SELECT supplier_id::text FROM supplier_ledger_entries
      GROUP BY supplier_id
      HAVING coalesce(sum(amount) FILTER (
               WHERE kind IN ('OPENING', 'BILL', 'BILL_VOID') AND due_at <= now()), 0)
           + coalesce(sum(amount) FILTER (
               WHERE kind IN ('PAYMENT', 'PAYMENT_VOID', 'RETURN', 'RETURN_VOID')), 0) > 0`;
    return rows.map((row) => row.supplier_id);
  }
}
