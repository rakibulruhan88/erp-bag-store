import { HttpStatus, Injectable } from '@nestjs/common';
import { rejection } from '../../common/errors/reject.js';
import { Prisma } from '../../generated/prisma/client.js';

type Tx = Prisma.TransactionClient;

export interface LockedCustomer {
  id: string;
  isActive: boolean;
  /** What they owe now, read while the customer is locked. */
  balance: Prisma.Decimal;
}

/**
 * The one way what a customer owes changes: an entry in their ledger,
 * written in the caller's transaction with the sale or payment it belongs to.
 * Callers lock the customer first, so two counters cannot both take the last
 * taka of a balance.
 */
@Injectable()
export class CustomerLedger {
  /** Locks the customer row for the rest of the transaction and reads the balance. */
  async lock(tx: Tx, customerId: string): Promise<LockedCustomer> {
    const rows = await tx.$queryRaw<Array<{ id: string; is_active: boolean }>>`
      SELECT id::text, is_active FROM customers WHERE id = ${customerId}::uuid FOR UPDATE`;
    const row = rows[0];
    if (!row) {
      throw rejection(HttpStatus.NOT_FOUND, 'CUSTOMER_NOT_FOUND', 'No such customer');
    }
    const sum = await tx.customerLedgerEntry.aggregate({
      where: { customerId },
      _sum: { amount: true },
    });
    return {
      id: row.id,
      isActive: row.is_active,
      balance: sum._sum.amount ?? new Prisma.Decimal(0),
    };
  }

  async post(
    tx: Tx,
    entry: {
      customerId: string;
      kind: 'OPENING' | 'SALE' | 'PAYMENT' | 'RETURN' | 'SALE_VOID' | 'PAYMENT_VOID' | 'MERGE';
      amount: Prisma.Decimal;
      saleId?: string | null;
      paymentId?: string | null;
      returnId?: string | null;
      otherCustomerId?: string | null;
      locationId?: string | null;
      note?: string | null;
      actorId: string;
    },
  ): Promise<void> {
    // Nothing owed and nothing paid says nothing.
    if (entry.amount.isZero()) {
      return;
    }
    await tx.customerLedgerEntry.create({
      data: {
        customerId: entry.customerId,
        kind: entry.kind,
        amount: entry.amount,
        saleId: entry.saleId ?? null,
        paymentId: entry.paymentId ?? null,
        returnId: entry.returnId ?? null,
        otherCustomerId: entry.otherCustomerId ?? null,
        locationId: entry.locationId ?? null,
        note: entry.note ?? null,
        createdById: entry.actorId,
      },
    });
  }
}
