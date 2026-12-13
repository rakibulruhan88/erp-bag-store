import { HttpStatus, Injectable } from '@nestjs/common';
import {
  toOffset,
  toPage,
  type AuthUser,
  type CreateSupplierInput,
  type PaginationQuery,
  type Supplier,
  type SupplierPage,
  type SupplierQuery,
  type SupplierStatement,
  type UpdateSupplierInput,
} from '@bag-erp/shared';
import { rejection } from '../../common/errors/reject.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { CountersService } from '../catalog/counters.service.js';
import { money, seesPurchaseMoney } from './purchasing-scope.js';
import { SupplierLedger, type SupplierMoney } from './supplier-ledger.js';

const SELECT = {
  id: true,
  code: true,
  name: true,
  phone: true,
  address: true,
  note: true,
  paymentTermDays: true,
  isActive: true,
} satisfies Prisma.SupplierSelect;
type Row = Prisma.SupplierGetPayload<{ select: typeof SELECT }>;

const notFound = () => rejection(HttpStatus.NOT_FOUND, 'SUPPLIER_NOT_FOUND', 'No such supplier');

@Injectable()
export class SuppliersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly counters: CountersService,
    private readonly ledger: SupplierLedger,
  ) {}

  async list(actor: AuthUser, query: SupplierQuery): Promise<SupplierPage> {
    // Which suppliers are overdue is money information too.
    const overdueIds =
      query.overdue && seesPurchaseMoney(actor) ? await this.ledger.overdueSupplierIds() : null;
    const where: Prisma.SupplierWhereInput = {
      AND: [
        query.status === 'all' ? {} : { isActive: query.status === 'active' },
        query.search
          ? {
              OR: [
                { name: { contains: query.search, mode: 'insensitive' } },
                { code: { contains: query.search, mode: 'insensitive' } },
                { phone: { contains: query.search } },
              ],
            }
          : {},
        overdueIds ? { id: { in: overdueIds } } : {},
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.supplier.findMany({
        where,
        select: SELECT,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        ...toOffset(query),
      }),
      this.prisma.supplier.count({ where }),
    ]);
    const amounts = await this.ledger.money(rows.map((row) => row.id));
    const seesMoney = seesPurchaseMoney(actor);
    return toPage(
      rows.map((row) => present(row, amounts.get(row.id), seesMoney)),
      total,
      query,
    );
  }

  async get(actor: AuthUser, id: string): Promise<Supplier> {
    const row = await this.prisma.supplier.findUnique({ where: { id }, select: SELECT });
    if (!row) {
      throw notFound();
    }
    const amounts = await this.ledger.money([id]);
    return present(row, amounts.get(id), seesPurchaseMoney(actor));
  }

  async create(actor: AuthUser, input: CreateSupplierInput): Promise<Supplier> {
    const id = await this.prisma.$transaction((tx) => this.insert(tx, actor, input));
    return this.get(actor, id);
  }

  /** Adds a supplier and what was already owed to them, inside the caller's transaction. */
  async insert(
    tx: Prisma.TransactionClient,
    actor: AuthUser,
    input: CreateSupplierInput,
  ): Promise<string> {
    const { openingBalance, ...fields } = input;
    const code = `SUP-${String(await this.counters.next('supplier', tx)).padStart(4, '0')}`;
    const created = await tx.supplier.create({ data: { ...fields, code }, select: { id: true } });
    if (openingBalance) {
      await this.ledger.post(tx, {
        supplierId: created.id,
        kind: 'OPENING',
        amount: new Prisma.Decimal(openingBalance),
        // Old dues are due already.
        dueAt: new Date(),
        note: 'Opening balance',
        actorId: actor.id,
      });
    }
    await this.audit.record(
      {
        action: 'supplier.create',
        actorUserId: actor.id,
        entityType: 'supplier',
        entityId: created.id,
        after: { code, name: fields.name, openingBalance },
      },
      tx,
    );
    return created.id;
  }

  async update(actor: AuthUser, id: string, input: UpdateSupplierInput): Promise<Supplier> {
    const before = await this.prisma.supplier.findUnique({ where: { id }, select: SELECT });
    if (!before) {
      throw notFound();
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.supplier.update({ where: { id }, data: input });
      await this.audit.record(
        {
          action: 'supplier.update',
          actorUserId: actor.id,
          entityType: 'supplier',
          entityId: id,
          before,
          after: input,
        },
        tx,
      );
    });
    return this.get(actor, id);
  }

  /** The supplier's ledger, newest first, with what was owed after each entry. */
  async statement(id: string, query: PaginationQuery): Promise<SupplierStatement> {
    const exists = await this.prisma.supplier.count({ where: { id } });
    if (exists === 0) {
      throw notFound();
    }
    const { skip, take } = toOffset(query);
    const [rows, total] = await Promise.all([
      this.prisma.$queryRaw<
        Array<{
          id: string;
          kind: Supplier['code'];
          amount: Prisma.Decimal;
          balance: Prisma.Decimal;
          due_at: Date | null;
          note: string | null;
          created_at: Date;
          created_by_id: string;
          full_name: string | null;
          receipt_id: string | null;
          receipt_number: string | null;
          payment_id: string | null;
          payment_number: string | null;
          return_id: string | null;
          return_number: string | null;
        }>
      >`
        SELECT entry.id::text, entry.kind::text, entry.amount, entry.balance, entry.due_at,
               entry.note, entry.created_at, entry.created_by_id::text, person.full_name,
               receipt.id::text AS receipt_id, receipt.number AS receipt_number,
               payment.id::text AS payment_id, payment.number AS payment_number,
               ret.id::text AS return_id, ret.number AS return_number
        FROM (
          SELECT *, sum(amount) OVER (ORDER BY created_at, id) AS balance
          FROM supplier_ledger_entries WHERE supplier_id = ${id}::uuid
        ) AS entry
        LEFT JOIN users AS person ON person.id = entry.created_by_id
        LEFT JOIN goods_receipts AS receipt ON receipt.id = entry.receipt_id
        LEFT JOIN supplier_payments AS payment ON payment.id = entry.payment_id
        LEFT JOIN purchase_returns AS ret ON ret.id = entry.return_id
        ORDER BY entry.created_at DESC, entry.id DESC
        OFFSET ${skip} LIMIT ${take}`,
      this.prisma.supplierLedgerEntry.count({ where: { supplierId: id } }),
    ]);
    return toPage(
      rows.map((row) => ({
        id: row.id,
        kind: row.kind as SupplierStatement['items'][number]['kind'],
        amount: money(new Prisma.Decimal(row.amount)),
        balance: money(new Prisma.Decimal(row.balance)),
        dueAt: row.due_at?.toISOString() ?? null,
        document:
          row.return_id && row.return_number
            ? { type: 'purchase_return' as const, id: row.return_id, number: row.return_number }
            : row.payment_id && row.payment_number
              ? {
                  type: 'supplier_payment' as const,
                  id: row.payment_id,
                  number: row.payment_number,
                }
              : row.receipt_id && row.receipt_number
                ? { type: 'goods_receipt' as const, id: row.receipt_id, number: row.receipt_number }
                : null,
        note: row.note,
        createdAt: row.created_at.toISOString(),
        createdBy: row.full_name ? { id: row.created_by_id, fullName: row.full_name } : null,
      })),
      total,
      query,
    );
  }
}

function present(row: Row, amounts: SupplierMoney | undefined, seesMoney: boolean): Supplier {
  return {
    ...row,
    lastBillAt: amounts?.lastBillAt?.toISOString() ?? null,
    ...(seesMoney
      ? {
          balance: money(amounts?.balance ?? new Prisma.Decimal(0)),
          overdue: money(amounts?.overdue ?? new Prisma.Decimal(0)),
        }
      : {}),
  };
}
