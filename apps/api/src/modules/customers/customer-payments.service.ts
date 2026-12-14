import { HttpStatus, Injectable } from '@nestjs/common';
import {
  PERMISSIONS,
  type AuthUser,
  type CollectPaymentInput,
  type CustomerPayment,
  type VoidCustomerPaymentInput,
} from '@bag-erp/shared';
import { rejection } from '../../common/errors/reject.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { CountersService } from '../catalog/counters.service.js';
import { assertAt } from '../inventory/stock-scope.js';
import { SmsService } from '../sms/sms.service.js';
import { CustomerLedger } from './customer-ledger.js';
import { SettingsService } from '../settings/settings.service.js';

const money = (value: Prisma.Decimal): string => value.toFixed(2);
const notFound = () => rejection(HttpStatus.NOT_FOUND, 'PAYMENT_NOT_FOUND', 'No such payment');

/**
 * Money a customer pays toward what they owe. Cash goes into the receiver's
 * open drawer at that store, so the shift's count expects it; other methods
 * need no shift. A payment is never more than what is owed.
 */
@Injectable()
export class CustomerPaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly counters: CountersService,
    private readonly ledger: CustomerLedger,
    private readonly sms: SmsService,
    private readonly settings: SettingsService,
  ) {}

  async collect(
    actor: AuthUser,
    customerId: string,
    input: CollectPaymentInput,
  ): Promise<CustomerPayment> {
    assertAt(actor, PERMISSIONS.CUSTOMER_COLLECT, input.locationId);
    const repeated = await this.findByKey(actor, input.idempotencyKey);
    if (repeated) {
      return this.get(repeated);
    }
    const amount = new Prisma.Decimal(input.amount);
    try {
      const id = await this.prisma.$transaction(
        async (tx) => {
          const customer = await this.ledger.lock(tx, customerId);
          if (amount.greaterThan(customer.balance)) {
            throw rejection(
              HttpStatus.CONFLICT,
              'OVERPAYMENT',
              'This is more than the customer owes',
              [money(customer.balance)],
            );
          }
          const sessionId =
            input.method === 'CASH' ? await this.openDrawer(tx, actor, input) : null;
          const number = `CPY-${String(await this.counters.next('customer_payment', tx)).padStart(5, '0')}`;
          const created = await tx.customerPayment.create({
            data: {
              number,
              customerId,
              locationId: input.locationId,
              sessionId,
              method: input.method,
              amount,
              reference: input.reference,
              note: input.note,
              receivedById: actor.id,
              idempotencyKey: input.idempotencyKey,
            },
            select: { id: true },
          });
          await this.ledger.post(tx, {
            customerId,
            kind: 'PAYMENT',
            amount: amount.negated(),
            paymentId: created.id,
            locationId: input.locationId,
            actorId: actor.id,
          });
          await this.audit.record(
            {
              action: 'customer.payment',
              actorUserId: actor.id,
              entityType: 'customer_payment',
              entityId: created.id,
              locationId: input.locationId,
              after: {
                number,
                customerId,
                method: input.method,
                amount: money(amount),
                owedAfter: money(customer.balance.minus(amount)),
              },
            },
            tx,
          );
          return created.id;
        },
        { timeout: 30_000 },
      );
      // After the payment is in: an SMS never holds it up or undoes it.
      await this.sms.afterPayment(id);
      return this.get(id);
    } catch (error) {
      // The same payment sent twice at once: the second finds the first.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const existing = await this.findByKey(actor, input.idempotencyKey);
        if (existing) {
          return this.get(existing);
        }
      }
      throw error;
    }
  }

  async get(id: string): Promise<CustomerPayment> {
    const row = await this.prisma.customerPayment.findUnique({
      where: { id },
      select: {
        id: true,
        number: true,
        customer: { select: { id: true, code: true, name: true } },
        customerId: true,
        location: { select: { id: true, code: true, name: true } },
        method: true,
        amount: true,
        reference: true,
        note: true,
        receivedById: true,
        createdAt: true,
        void: { select: { createdAt: true, reason: true, voidedById: true } },
      },
    });
    if (!row || row.method === 'CREDIT' || row.method === 'EXCHANGE') {
      throw notFound();
    }
    const method = row.method;
    const [receiver, voider, after] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: row.receivedById },
        select: { id: true, fullName: true },
      }),
      row.void
        ? this.prisma.user.findUnique({
            where: { id: row.void.voidedById },
            select: { id: true, fullName: true },
          })
        : null,
      // What was owed once this payment was in: every entry up to and including it.
      this.prisma.$queryRaw<Array<{ balance: Prisma.Decimal | null }>>`
        SELECT sum(e.amount) AS balance FROM customer_ledger_entries e
        WHERE e.customer_id = ${row.customerId}::uuid
          AND (e.created_at, e.id) <= (
            SELECT created_at, id FROM customer_ledger_entries
            WHERE payment_id = ${row.id}::uuid AND kind = 'PAYMENT'
          )`,
    ]);
    return {
      id: row.id,
      number: row.number,
      customer: row.customer,
      location: row.location,
      method,
      amount: money(row.amount),
      reference: row.reference,
      note: row.note,
      receivedBy: receiver,
      at: row.createdAt.toISOString(),
      balanceBefore: money((after[0]?.balance ?? new Prisma.Decimal(0)).plus(row.amount)),
      balanceAfter: money(after[0]?.balance ?? new Prisma.Decimal(0)),
      voided: row.void
        ? { at: row.void.createdAt.toISOString(), reason: row.void.reason, by: voider }
        : null,
    };
  }

  /**
   * Takes back a payment recorded by mistake: what it paid off is owed again.
   * Someone other than the receiver, with `customer.payment_void` at that
   * store, does it. Cash can come back only while its shift is open and the
   * drawer still holds it.
   */
  async void(
    actor: AuthUser,
    id: string,
    input: VoidCustomerPaymentInput,
  ): Promise<CustomerPayment> {
    const payment = await this.prisma.customerPayment.findUnique({
      where: { id },
      select: {
        id: true,
        number: true,
        customerId: true,
        locationId: true,
        sessionId: true,
        method: true,
        amount: true,
        receivedById: true,
      },
    });
    if (!payment || payment.method === 'CREDIT' || payment.method === 'EXCHANGE') {
      throw notFound();
    }
    assertAt(actor, PERMISSIONS.CUSTOMER_PAYMENT_VOID, payment.locationId);
    const selfApproved = payment.receivedById === actor.id;
    if (selfApproved && !(await this.settings.maySelfApprove(actor))) {
      throw rejection(
        HttpStatus.FORBIDDEN,
        'CANNOT_DECIDE_OWN',
        'Someone other than the person who took the payment must void it',
      );
    }
    await this.prisma.$transaction(async (tx) => {
      await this.ledger.lock(tx, payment.customerId);
      if ((await tx.customerPaymentVoid.count({ where: { paymentId: payment.id } })) > 0) {
        throw rejection(
          HttpStatus.CONFLICT,
          'PAYMENT_ALREADY_VOIDED',
          'This payment is already voided',
        );
      }
      if (payment.sessionId) {
        const shift = await tx.$queryRaw<Array<{ status: string }>>`
          SELECT status::text FROM register_sessions WHERE id = ${payment.sessionId}::uuid FOR SHARE`;
        if (shift[0]?.status !== 'OPEN') {
          throw rejection(
            HttpStatus.CONFLICT,
            'PAYMENT_SHIFT_CLOSED',
            'The shift that took this cash is closed; the cash is already counted',
          );
        }
      }
      await tx.customerPaymentVoid.create({
        data: { paymentId: payment.id, reason: input.reason, voidedById: actor.id },
      });
      await this.ledger.post(tx, {
        customerId: payment.customerId,
        kind: 'PAYMENT_VOID',
        amount: payment.amount,
        paymentId: payment.id,
        locationId: payment.locationId,
        actorId: actor.id,
      });
      await this.audit.record(
        {
          action: 'customer.payment_void',
          actorUserId: actor.id,
          entityType: 'customer_payment',
          entityId: payment.id,
          locationId: payment.locationId,
          after: {
            number: payment.number,
            amount: money(payment.amount),
            method: payment.method,
            reason: input.reason,
            selfApproved,
          },
        },
        tx,
      );
    });
    return this.get(id);
  }

  /**
   * The receiver's own open shift at this store, locked against closing
   * until this payment is in, so the count at closing includes it.
   */
  private async openDrawer(
    tx: Prisma.TransactionClient,
    actor: AuthUser,
    input: CollectPaymentInput,
  ): Promise<string> {
    const rows = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id::text FROM register_sessions
      WHERE opened_by_id = ${actor.id}::uuid AND location_id = ${input.locationId}::uuid
        AND status = 'OPEN'
      FOR SHARE`;
    const shift = rows[0];
    if (!shift) {
      throw rejection(
        HttpStatus.CONFLICT,
        'NO_OPEN_SHIFT',
        'Open a shift at this store to take cash',
      );
    }
    return shift.id;
  }

  private async findByKey(actor: AuthUser, key: string): Promise<string | null> {
    const row = await this.prisma.customerPayment.findUnique({
      where: { receivedById_idempotencyKey: { receivedById: actor.id, idempotencyKey: key } },
      select: { id: true },
    });
    return row?.id ?? null;
  }
}
