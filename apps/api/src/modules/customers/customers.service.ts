import { HttpStatus, Injectable } from '@nestjs/common';
import {
  normalizeBdPhone,
  PERMISSIONS,
  hasPermission,
  locationsWithPermission,
  ageBalance,
  toOffset,
  toPage,
  type AgedBalance,
  type AgingPage,
  type AgingQuery,
  type AgingRow,
  type AuthUser,
  type CreateCustomerInput,
  type Customer,
  type CustomerContext,
  type CustomerEntryKind,
  type CustomerLedgerPage,
  type CustomerPage,
  type CustomerQuery,
  type PaginationQuery,
  type MergeCustomerInput,
  type UpdateCustomerInput,
  SELLING_LOCATION_TYPES,
} from '@bag-erp/shared';
import { FieldCipher } from '../../common/crypto/field-cipher.js';
import { rejection } from '../../common/errors/reject.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { CountersService } from '../catalog/counters.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { CustomerLedger } from './customer-ledger.js';

type Tx = Prisma.TransactionClient;

const ZERO = new Prisma.Decimal(0);
const money = (value: Prisma.Decimal | string | number): string =>
  new Prisma.Decimal(value).toFixed(2);

const notFound = () => rejection(HttpStatus.NOT_FOUND, 'CUSTOMER_NOT_FOUND', 'No such customer');

interface ListRow {
  id: string;
  code: string;
  name: string;
  phone_encrypted: string;
  kind: 'RETAIL' | 'WHOLESALE';
  is_active: boolean;
  credit_limit: Prisma.Decimal | null;
  balance: Prisma.Decimal;
  last_activity: Date | null;
  total: bigint;
  owed_total: Prisma.Decimal | null;
}

/**
 * Customers belong to the whole business: one bought at Store 1, another day
 * at Store 2. The phone number is stored encrypted; it is found by a keyed
 * hash of the full number or by its last four digits.
 */
@Injectable()
export class CustomersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly counters: CountersService,
    private readonly ledger: CustomerLedger,
    private readonly cipher: FieldCipher,
    private readonly settings: SettingsService,
  ) {}

  async context(actor: AuthUser): Promise<CustomerContext> {
    const places = locationsWithPermission(actor, PERMISSIONS.CUSTOMER_COLLECT);
    const [stores, business] = await Promise.all([
      this.prisma.location.findMany({
        where: {
          type: { in: [...SELLING_LOCATION_TYPES] },
          isActive: true,
          ...(places === 'all' ? {} : { id: { in: places } }),
        },
        select: { id: true, code: true, name: true },
        orderBy: { code: 'asc' },
      }),
      this.settings.businessProfile(),
    ]);
    return { collectAt: stores, shop: business.name };
  }

  async list(query: CustomerQuery): Promise<CustomerPage> {
    const conditions: Prisma.Sql[] = [];
    conditions.push(
      query.filter === 'inactive'
        ? Prisma.sql`c.is_active = false`
        : Prisma.sql`c.is_active = true`,
    );
    if (query.filter === 'owing') {
      conditions.push(Prisma.sql`coalesce(b.balance, 0) > 0`);
    }
    if (query.kind) {
      conditions.push(Prisma.sql`c.kind = ${query.kind}::customer_kind`);
    }
    const search = this.searchCondition(query.search);
    if (search) {
      conditions.push(search);
    }
    const order =
      query.filter === 'owing'
        ? Prisma.sql`ORDER BY coalesce(b.balance, 0) DESC, c.name ASC`
        : Prisma.sql`ORDER BY c.name ASC, c.code ASC`;
    const { skip, take } = toOffset(query);
    const rows = await this.prisma.$queryRaw<ListRow[]>`
      SELECT c.id::text, c.code, c.name, c.phone_encrypted, c.kind::text AS kind, c.is_active,
        c.credit_limit, coalesce(b.balance, 0) AS balance,
        greatest(b.last_at, s.last_at) AS last_activity,
        count(*) OVER () AS total,
        sum(greatest(coalesce(b.balance, 0), 0)) OVER () AS owed_total
      FROM customers c
      LEFT JOIN (
        SELECT customer_id, sum(amount) AS balance, max(created_at) AS last_at
        FROM customer_ledger_entries GROUP BY customer_id
      ) b ON b.customer_id = c.id
      LEFT JOIN LATERAL (
        SELECT max(created_at) AS last_at FROM sales WHERE customer_id = c.id
      ) s ON true
      WHERE ${Prisma.join(conditions, ' AND ')}
      ${order}
      LIMIT ${take} OFFSET ${skip}`;
    const total = Number(rows[0]?.total ?? 0);
    // A page past the end still reports what is owed overall.
    const owedTotal =
      rows[0]?.owed_total ?? (total === 0 && skip > 0 ? await this.owedTotal() : ZERO);
    return {
      ...toPage(
        rows.map((row) => ({
          id: row.id,
          code: row.code,
          name: row.name,
          phone: this.cipher.decrypt(row.phone_encrypted),
          kind: row.kind,
          isActive: row.is_active,
          balance: money(row.balance),
          creditLimit: row.credit_limit && money(row.credit_limit),
          lastActivityAt: row.last_activity?.toISOString() ?? null,
        })),
        total,
        query,
      ),
      owedTotal: money(owedTotal),
    };
  }

  async get(id: string): Promise<Customer> {
    const row = await this.prisma.customer.findUnique({
      where: { id },
      select: {
        id: true,
        code: true,
        name: true,
        phoneEncrypted: true,
        address: true,
        note: true,
        kind: true,
        isActive: true,
        creditLimit: true,
        creditDays: true,
        createdAt: true,
        createdById: true,
        mergedInto: { select: { id: true, code: true, name: true } },
      },
    });
    if (!row) {
      throw notFound();
    }
    const [balance, paid, purchases, lastEntry, lastSale, creator, aging] = await Promise.all([
      this.prisma.customerLedgerEntry.aggregate({
        where: { customerId: id },
        _sum: { amount: true },
      }),
      this.prisma.customerPayment.aggregate({
        where: { customerId: id, void: null },
        _sum: { amount: true },
      }),
      this.prisma.sale.aggregate({
        where: { customerId: id, status: 'POSTED' },
        _count: { _all: true },
        _sum: { total: true },
      }),
      this.prisma.customerLedgerEntry.findFirst({
        where: { customerId: id },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true },
      }),
      this.prisma.sale.findFirst({
        where: { customerId: id },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true },
      }),
      this.prisma.user.findUnique({
        where: { id: row.createdById },
        select: { id: true, fullName: true },
      }),
      this.agedBalances([id], new Map([[id, row.creditDays]])),
    ]);
    const times = [lastEntry?.createdAt, lastSale?.createdAt].filter(
      (value): value is Date => value instanceof Date,
    );
    const last = times.length > 0 ? new Date(Math.max(...times.map((t) => t.getTime()))) : null;
    return {
      id: row.id,
      code: row.code,
      name: row.name,
      phone: this.cipher.decrypt(row.phoneEncrypted),
      kind: row.kind,
      isActive: row.isActive,
      balance: money(balance._sum.amount ?? ZERO),
      creditLimit: row.creditLimit && money(row.creditLimit),
      lastActivityAt: last?.toISOString() ?? null,
      address: row.address,
      note: row.note,
      createdAt: row.createdAt.toISOString(),
      createdBy: creator,
      purchases: {
        count: purchases._count._all,
        total: money(purchases._sum.total ?? ZERO),
      },
      paidTotal: money(paid._sum.amount ?? ZERO),
      mergedInto: row.mergedInto,
      creditDays: row.creditDays,
      aging: aging.get(id) ?? ageBalance([], new Date(), row.creditDays),
    };
  }

  /**
   * Who owes what, split by how old it is (0–30, 31–60, 61–90, over 90
   * days), with what is past each customer's credit days. Payments settle
   * the oldest debts first, so what is owed is the newest debts.
   */
  async aging(query: AgingQuery): Promise<AgingPage> {
    const conditions: Prisma.Sql[] = [Prisma.sql`b.balance > 0`];
    if (query.kind !== 'all') {
      conditions.push(Prisma.sql`c.kind = ${query.kind}::customer_kind`);
    }
    const search = this.searchCondition(query.search);
    if (search) {
      conditions.push(search);
    }
    const owing = await this.prisma.$queryRaw<
      Array<{
        id: string;
        code: string;
        name: string;
        kind: 'RETAIL' | 'WHOLESALE';
        balance: Prisma.Decimal;
        credit_limit: Prisma.Decimal | null;
        credit_days: number | null;
      }>
    >`
      SELECT c.id::text, c.code, c.name, c.kind::text AS kind, b.balance,
        c.credit_limit, c.credit_days
      FROM customers c
      JOIN (
        SELECT customer_id, sum(amount) AS balance
        FROM customer_ledger_entries GROUP BY customer_id
      ) b ON b.customer_id = c.id
      WHERE ${Prisma.join(conditions, ' AND ')}`;
    const aged = await this.agedBalances(
      owing.map((row) => row.id),
      new Map(owing.map((row) => [row.id, row.credit_days])),
    );
    const rows: AgingRow[] = owing
      .map((row) => {
        const age = aged.get(row.id) ?? ageBalance([], new Date(), row.credit_days);
        return {
          id: row.id,
          code: row.code,
          name: row.name,
          kind: row.kind,
          balance: money(row.balance),
          creditLimit: row.credit_limit && money(row.credit_limit),
          creditDays: row.credit_days,
          ...age,
        };
      })
      .filter((row) => {
        if (query.filter === 'overdue') {
          return !new Prisma.Decimal(row.overdue).isZero();
        }
        if (query.filter === 'over_limit') {
          return (
            row.creditLimit !== null && new Prisma.Decimal(row.balance).greaterThan(row.creditLimit)
          );
        }
        return true;
      })
      .sort(
        (a, b) =>
          new Prisma.Decimal(b.balance).comparedTo(a.balance) || a.name.localeCompare(b.name),
      );
    const sum = (pick: (row: AgingRow) => string) =>
      money(rows.reduce((total, row) => total.plus(pick(row)), ZERO));
    const { skip, take } = toOffset(query);
    return {
      ...toPage(rows.slice(skip, skip + take), rows.length, query),
      totals: {
        balance: sum((row) => row.balance),
        overdue: sum((row) => row.overdue),
        current: sum((row) => row.buckets.current),
        days31to60: sum((row) => row.buckets.days31to60),
        days61to90: sum((row) => row.buckets.days61to90),
        over90: sum((row) => row.buckets.over90),
      },
    };
  }

  /**
   * The age split of each customer's balance. One window query finds, for
   * each customer who owes something, the newest debts that make up the
   * balance (the part of the oldest of them still owed, then the rest whole).
   */
  private async agedBalances(
    ids: string[],
    creditDays: Map<string, number | null>,
  ): Promise<Map<string, AgedBalance>> {
    if (ids.length === 0) {
      return new Map();
    }
    const parts = await this.prisma.$queryRaw<
      Array<{ customer_id: string; open: Prisma.Decimal; created_at: Date }>
    >`
      WITH bal AS (
        SELECT customer_id, sum(amount) AS balance
        FROM customer_ledger_entries
        WHERE customer_id = ANY(${ids}::uuid[])
        GROUP BY customer_id
        HAVING sum(amount) > 0
      ), debts AS (
        SELECT e.customer_id, e.amount, e.created_at,
          sum(e.amount) OVER (
            PARTITION BY e.customer_id ORDER BY e.created_at DESC, e.id DESC
          ) AS running
        FROM customer_ledger_entries e
        JOIN bal ON bal.customer_id = e.customer_id
        WHERE e.amount > 0
      )
      SELECT d.customer_id::text,
        least(d.amount, bal.balance - (d.running - d.amount)) AS open,
        d.created_at
      FROM debts d JOIN bal ON bal.customer_id = d.customer_id
      WHERE d.running - d.amount < bal.balance`;
    const byCustomer = new Map<string, Array<{ amount: string; at: Date }>>();
    for (const part of parts) {
      const list = byCustomer.get(part.customer_id) ?? [];
      list.push({ amount: money(part.open), at: part.created_at });
      byCustomer.set(part.customer_id, list);
    }
    const now = new Date();
    return new Map(
      [...byCustomer].map(([id, list]) => [id, ageBalance(list, now, creditDays.get(id) ?? null)]),
    );
  }

  /** Name, code, a full number, or its last four digits. */
  private searchCondition(text: string | undefined): Prisma.Sql | null {
    const search = text?.trim();
    if (!search) {
      return null;
    }
    const phone = normalizeBdPhone(search);
    if (phone) {
      return Prisma.sql`c.phone_hash = ${this.cipher.lookupHash(phone)}`;
    }
    if (/^\d{4}$/.test(search)) {
      return Prisma.sql`(c.phone_last4 = ${search} OR c.code ILIKE ${`%${search}%`})`;
    }
    const like = `%${search.replace(/[%_\\]/g, '\\$&')}%`;
    return Prisma.sql`(c.name ILIKE ${like} OR c.code ILIKE ${like})`;
  }

  /** Setting how much someone may owe, or their days to pay, needs `credit.limit`. */
  private assertMaySetCredit(actor: AuthUser): void {
    if (!hasPermission(actor, PERMISSIONS.CREDIT_LIMIT)) {
      throw rejection(
        HttpStatus.FORBIDDEN,
        'CREDIT_LIMIT_NOT_ALLOWED',
        "You may not set a customer's credit limit or days to pay",
      );
    }
  }

  /**
   * Makes two records of the same person one: `fromId`'s purchases move to
   * `id`, and what it owes moves across as a pair of ledger entries (the
   * ledger itself is never rewritten). The duplicate is switched off and
   * points to the customer it joined; its old payments stay on its own page.
   */
  async merge(actor: AuthUser, id: string, input: MergeCustomerInput): Promise<Customer> {
    if (id === input.fromId) {
      throw rejection(HttpStatus.BAD_REQUEST, 'MERGE_SAME', 'Choose a different customer to merge');
    }
    await this.prisma.$transaction(async (tx) => {
      // Locked in a fixed order, so two merges of the same pair cannot deadlock.
      const [first, second] = [id, input.fromId].sort();
      const locked = new Map(
        await Promise.all(
          [first ?? '', second ?? ''].map(async (customerId) => {
            const customer = await this.ledger.lock(tx, customerId);
            return [customerId, customer] as const;
          }),
        ),
      );
      const rows = await tx.customer.findMany({
        where: { id: { in: [id, input.fromId] } },
        select: { id: true, code: true, name: true, isActive: true, mergedIntoId: true },
      });
      const target = rows.find((row) => row.id === id);
      const from = rows.find((row) => row.id === input.fromId);
      if (!target || !from) {
        throw notFound();
      }
      if (!target.isActive || target.mergedIntoId) {
        throw rejection(
          HttpStatus.CONFLICT,
          'MERGE_TARGET_OFF',
          'Merge into a customer who is switched on',
        );
      }
      if (from.mergedIntoId) {
        throw rejection(HttpStatus.CONFLICT, 'MERGE_ALREADY', 'That record was already merged');
      }
      const balance = locked.get(input.fromId)?.balance ?? ZERO;
      if (!balance.isZero()) {
        await this.ledger.post(tx, {
          customerId: from.id,
          kind: 'MERGE',
          amount: balance.negated(),
          otherCustomerId: target.id,
          actorId: actor.id,
        });
        await this.ledger.post(tx, {
          customerId: target.id,
          kind: 'MERGE',
          amount: balance,
          otherCustomerId: from.id,
          actorId: actor.id,
        });
      }
      const moved = await tx.sale.updateMany({
        where: { customerId: from.id },
        data: { customerId: target.id },
      });
      await tx.customer.update({
        where: { id: from.id },
        data: { isActive: false, mergedIntoId: target.id, mergedAt: new Date() },
      });
      await this.audit.record(
        {
          action: 'customer.merge',
          actorUserId: actor.id,
          entityType: 'customer',
          entityId: target.id,
          after: {
            into: target.code,
            from: from.code,
            balanceMoved: money(balance),
            salesMoved: moved.count,
          },
        },
        tx,
      );
    });
    return this.get(id);
  }

  async create(actor: AuthUser, input: CreateCustomerInput): Promise<Customer> {
    this.assertMayCreate(actor, input);
    const hash = this.cipher.lookupHash(input.phone);
    await this.assertPhoneFree(hash);
    try {
      const id = await this.prisma.$transaction((tx) => this.insert(tx, actor, input));
      return this.get(id);
    } catch (error) {
      throw this.phoneTaken(error) ?? error;
    }
  }

  /** Recording an old balance needs `credit.give`; a credit limit or days, `credit.limit`. */
  assertMayCreate(actor: AuthUser, input: CreateCustomerInput): void {
    const opening = new Prisma.Decimal(input.openingBalance);
    if (!opening.isZero() && !hasPermission(actor, PERMISSIONS.CREDIT_GIVE)) {
      throw rejection(
        HttpStatus.FORBIDDEN,
        'CREDIT_NOT_ALLOWED',
        'You may not record what a customer owes',
      );
    }
    if ((input.creditLimit ?? null) !== null || (input.creditDays ?? null) !== null) {
      this.assertMaySetCredit(actor);
    }
  }

  /** Which of these phone numbers already belong to a customer. */
  async takenPhones(phones: string[]): Promise<Set<string>> {
    const hashes = new Map(phones.map((phone) => [this.cipher.lookupHash(phone), phone]));
    const rows = await this.prisma.customer.findMany({
      where: { phoneHash: { in: [...hashes.keys()] } },
      select: { phoneHash: true },
    });
    return new Set(rows.flatMap((row) => hashes.get(row.phoneHash) ?? []));
  }

  /**
   * Adds a customer and their opening balance inside the caller's
   * transaction. The caller has checked `assertMayCreate()`.
   */
  async insert(tx: Tx, actor: AuthUser, input: CreateCustomerInput): Promise<string> {
    const opening = new Prisma.Decimal(input.openingBalance);
    const creditLimit = input.creditLimit ?? null;
    const creditDays = input.creditDays ?? null;
    const code = `CUS-${String(await this.counters.next('customer', tx)).padStart(5, '0')}`;
    const created = await tx.customer.create({
      data: {
        code,
        name: input.name,
        phoneEncrypted: this.cipher.encrypt(input.phone),
        phoneHash: this.cipher.lookupHash(input.phone),
        phoneLast4: input.phone.slice(-4),
        address: input.address,
        note: input.note,
        kind: input.kind,
        creditLimit: creditLimit === null ? null : new Prisma.Decimal(creditLimit),
        creditDays,
        createdById: actor.id,
      },
      select: { id: true },
    });
    await this.ledger.post(tx, {
      customerId: created.id,
      kind: 'OPENING',
      amount: opening,
      note: 'Owed before this software',
      actorId: actor.id,
    });
    // The number itself never goes into the audit log, only that it was set.
    await this.audit.record(
      {
        action: 'customer.create',
        actorUserId: actor.id,
        entityType: 'customer',
        entityId: created.id,
        after: {
          code,
          name: input.name,
          kind: input.kind,
          openingBalance: money(opening),
          creditLimit,
          creditDays,
        },
      },
      tx,
    );
    return created.id;
  }

  async update(actor: AuthUser, id: string, input: UpdateCustomerInput): Promise<Customer> {
    const before = await this.prisma.customer.findUnique({
      where: { id },
      select: {
        name: true,
        phoneHash: true,
        address: true,
        note: true,
        kind: true,
        isActive: true,
        creditLimit: true,
        creditDays: true,
      },
    });
    if (!before) {
      throw notFound();
    }
    // Left out: kept as it is.
    const limit =
      input.creditLimit === undefined
        ? before.creditLimit
        : input.creditLimit === null
          ? null
          : new Prisma.Decimal(input.creditLimit);
    const days = input.creditDays === undefined ? before.creditDays : input.creditDays;
    const limitChanged =
      limit === null || before.creditLimit === null
        ? limit !== before.creditLimit
        : !limit.equals(before.creditLimit);
    if (limitChanged || days !== before.creditDays) {
      this.assertMaySetCredit(actor);
    }
    const hash = this.cipher.lookupHash(input.phone);
    const phoneChanged = hash !== before.phoneHash;
    if (phoneChanged) {
      await this.assertPhoneFree(hash);
    }
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.customer.update({
          where: { id },
          data: {
            name: input.name,
            ...(phoneChanged
              ? {
                  phoneEncrypted: this.cipher.encrypt(input.phone),
                  phoneHash: hash,
                  phoneLast4: input.phone.slice(-4),
                }
              : {}),
            address: input.address,
            note: input.note,
            kind: input.kind,
            isActive: input.isActive,
            creditLimit: limit,
            creditDays: days,
          },
        });
        await this.audit.record(
          {
            action: 'customer.update',
            actorUserId: actor.id,
            entityType: 'customer',
            entityId: id,
            before: {
              name: before.name,
              address: before.address,
              note: before.note,
              kind: before.kind,
              isActive: before.isActive,
              creditLimit: before.creditLimit && money(before.creditLimit),
              creditDays: before.creditDays,
            },
            after: {
              name: input.name,
              address: input.address,
              note: input.note,
              kind: input.kind,
              isActive: input.isActive,
              creditLimit: limit && money(limit),
              creditDays: days,
              ...(phoneChanged ? { phone: 'changed' } : {}),
            },
          },
          tx,
        );
      });
    } catch (error) {
      throw this.phoneTaken(error) ?? error;
    }
    return this.get(id);
  }

  /** The ledger, newest first, each entry with what was owed after it. */
  async ledgerOf(id: string, query: PaginationQuery): Promise<CustomerLedgerPage> {
    const exists = await this.prisma.customer.count({ where: { id } });
    if (exists === 0) {
      throw notFound();
    }
    const { skip, take } = toOffset(query);
    const [rows, total] = await Promise.all([
      this.prisma.$queryRaw<
        Array<{
          id: string;
          kind: CustomerEntryKind;
          amount: Prisma.Decimal;
          balance_after: Prisma.Decimal;
          created_at: Date;
          created_by_id: string;
          location_id: string | null;
          sale_id: string | null;
          payment_id: string | null;
          return_id: string | null;
          other_customer_id: string | null;
          note: string | null;
        }>
      >`
        SELECT * FROM (
          SELECT id::text, kind::text AS kind, amount,
            sum(amount) OVER (ORDER BY created_at, id) AS balance_after,
            created_at, created_by_id::text, location_id::text, sale_id::text,
            payment_id::text, return_id::text, other_customer_id::text, note
          FROM customer_ledger_entries WHERE customer_id = ${id}::uuid
        ) entries
        ORDER BY created_at DESC, id DESC
        LIMIT ${take} OFFSET ${skip}`,
      this.prisma.customerLedgerEntry.count({ where: { customerId: id } }),
    ]);
    const ids = <T>(pick: (row: (typeof rows)[number]) => T | null) => [
      ...new Set(rows.map(pick).filter((value): value is T => value !== null)),
    ];
    const [people, locations, sales, payments, returns, others] = await Promise.all([
      this.prisma.user.findMany({
        where: { id: { in: ids((row) => row.created_by_id) } },
        select: { id: true, fullName: true },
      }),
      this.prisma.location.findMany({
        where: { id: { in: ids((row) => row.location_id) } },
        select: { id: true, code: true, name: true },
      }),
      this.prisma.sale.findMany({
        where: { id: { in: ids((row) => row.sale_id) } },
        select: { id: true, number: true },
      }),
      this.prisma.customerPayment.findMany({
        where: { id: { in: ids((row) => row.payment_id) } },
        select: { id: true, number: true, method: true, void: { select: { id: true } } },
      }),
      this.prisma.saleReturn.findMany({
        where: { id: { in: ids((row) => row.return_id) } },
        select: { id: true, number: true },
      }),
      this.prisma.customer.findMany({
        where: { id: { in: ids((row) => row.other_customer_id) } },
        select: { id: true, code: true, name: true },
      }),
    ]);
    const byId = <T extends { id: string }>(list: T[]) =>
      new Map(list.map((item) => [item.id, item]));
    const [personOf, placeOf, saleOf, paymentOf, returnOf, otherOf] = [
      byId(people),
      byId(locations),
      byId(sales),
      byId(payments),
      byId(returns),
      byId(others),
    ];
    return toPage(
      rows.map((row) => {
        const payment = row.payment_id ? paymentOf.get(row.payment_id) : undefined;
        return {
          id: row.id,
          kind: row.kind,
          amount: money(row.amount),
          balanceAfter: money(row.balance_after),
          at: row.created_at.toISOString(),
          by: personOf.get(row.created_by_id) ?? null,
          location: (row.location_id && placeOf.get(row.location_id)) || null,
          sale: (row.sale_id && saleOf.get(row.sale_id)) || null,
          payment:
            payment && payment.method !== 'CREDIT' && payment.method !== 'EXCHANGE'
              ? {
                  id: payment.id,
                  number: payment.number,
                  method: payment.method,
                  voided: payment.void !== null,
                }
              : null,
          return: (row.return_id && returnOf.get(row.return_id)) || null,
          other: (row.other_customer_id && otherOf.get(row.other_customer_id)) || null,
          note: row.note,
        };
      }),
      total,
      query,
    );
  }

  private async owedTotal(): Promise<Prisma.Decimal> {
    const rows = await this.prisma.$queryRaw<Array<{ owed: Prisma.Decimal | null }>>`
      SELECT sum(greatest(balance, 0)) AS owed FROM (
        SELECT sum(amount) AS balance FROM customer_ledger_entries GROUP BY customer_id
      ) b`;
    return rows[0]?.owed ?? ZERO;
  }

  private async assertPhoneFree(hash: string): Promise<void> {
    const holder = await this.prisma.customer.findUnique({
      where: { phoneHash: hash },
      select: { code: true, name: true },
    });
    if (holder) {
      throw rejection(
        HttpStatus.CONFLICT,
        'CUSTOMER_PHONE_TAKEN',
        'Another customer has this number',
        [`${holder.code} ${holder.name}`],
      );
    }
  }

  private phoneTaken(error: unknown) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002' &&
      JSON.stringify(error.meta ?? {}).includes('phone_hash')
    ) {
      return rejection(
        HttpStatus.CONFLICT,
        'CUSTOMER_PHONE_TAKEN',
        'Another customer has this number',
      );
    }
    return null;
  }
}
