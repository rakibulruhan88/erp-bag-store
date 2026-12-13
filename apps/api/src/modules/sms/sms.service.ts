import { HttpStatus, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import {
  countSegments,
  hasGlobalPermission,
  normalizeBdPhone,
  PERMISSIONS,
  renderSms,
  SMS_DELIVERY_REPORTS,
  SMS_EVENTS,
  SMS_PROVIDERS,
  SMS_TEMPLATE_DEFS,
  smsAmount,
  smsTemplateDef,
  toOffset,
  toPage,
  type AuthUser,
  type SaveSmsTemplateInput,
  type SmsBalance,
  type SmsEvent,
  type SmsLogEvent,
  type SmsMessage,
  type SmsMessagePage,
  type SmsMessageQuery,
  type SmsProvider,
  type SmsSettings,
  type SmsSetup,
  type SmsStatus,
  type SmsTemplate,
  type SmsTemplateList,
  type SmsVars,
} from '@bag-erp/shared';
import { FieldCipher } from '../../common/crypto/field-cipher.js';
import { rejection } from '../../common/errors/reject.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { JobsService } from '../jobs/jobs.service.js';
import { SettingsService } from '../settings/settings.service.js';
import * as gateways from './gateways/index.js';

export const SMS_SEND_QUEUE = 'sms-send';
export const SMS_STATUS_QUEUE = 'sms-status';

/** Tries before a temporary failure (network, gateway down) is given up. */
const MAX_ATTEMPTS = 5;
/** Delivery checks: one minute after sending, then a few more spaced out. */
const STATUS_CHECKS = 5;
/** Nobody needs this many messages a day; stops a mistake from running up the bill. */
const MAX_PER_CUSTOMER_DAY = 12;

const SELECT = {
  id: true,
  event: true,
  phoneEncrypted: true,
  body: true,
  segments: true,
  encoding: true,
  status: true,
  provider: true,
  senderId: true,
  testMode: true,
  error: true,
  attempts: true,
  createdById: true,
  createdAt: true,
  sentAt: true,
  deliveredAt: true,
  customer: { select: { id: true, code: true, name: true } },
  sale: { select: { id: true, number: true } },
  payment: { select: { id: true, number: true } },
} satisfies Prisma.SmsMessageSelect;
type Row = Prisma.SmsMessageGetPayload<{ select: typeof SELECT }>;

const notFound = () => rejection(HttpStatus.NOT_FOUND, 'SMS_NOT_FOUND', 'No such message');
const isProvider = (value: string | null): value is SmsProvider =>
  value !== null && (SMS_PROVIDERS as readonly string[]).includes(value);
const errorText = (error: unknown) =>
  (error instanceof Error ? error.message : String(error)).slice(0, 500);

interface Outgoing {
  event: SmsLogEvent;
  phone: string;
  body: string;
  customerId?: string | null;
  saleId?: string | null;
  paymentId?: string | null;
  actorId?: string | null;
}

/**
 * SMS to customers through a Bangladeshi gateway (BulkSMSBD, smsgat.com,
 * Alpha SMS or Automas), with the key kept encrypted. Every message is logged
 * first and sent by a background job, so a sale or payment never waits on a
 * gateway; a temporary failure is tried again, and gateways that report
 * delivery are asked later whether it arrived.
 */
/** The least time between two reminders to one customer. */
const REMINDER_GAP_HOURS = 12;

@Injectable()
export class SmsService implements OnModuleInit {
  private readonly logger = new Logger(SmsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly cipher: FieldCipher,
    private readonly settings: SettingsService,
    private readonly jobs: JobsService,
  ) {}

  onModuleInit(): void {
    this.jobs.register(SMS_SEND_QUEUE, async (data) => {
      const id = this.idOf(data);
      if (id) {
        await this.attempt(id);
      }
    });
    this.jobs.register(SMS_STATUS_QUEUE, async (data) => {
      const id = this.idOf(data);
      if (id) {
        await this.checkDelivery(id);
      }
    });
  }

  // Setup

  async setup(): Promise<SmsSetup> {
    const [settings, rows] = await Promise.all([
      this.settings.smsSettings(),
      this.prisma.smsGateway.findMany({
        select: { provider: true, keyHint: true, connectedAt: true },
      }),
    ]);
    return {
      settings,
      gateways: SMS_PROVIDERS.map((provider) => {
        const row = rows.find((entry) => entry.provider === provider);
        return {
          provider,
          connected: Boolean(row),
          keyHint: row?.keyHint ?? null,
          connectedAt: row?.connectedAt.toISOString() ?? null,
        };
      }),
    };
  }

  async saveSettings(actor: AuthUser, input: SmsSettings): Promise<SmsSetup> {
    await this.settings.setSmsSettings(actor, input);
    return this.setup();
  }

  /** Checks the key with the gateway (nothing is sent), then keeps it encrypted. */
  async connect(actor: AuthUser, provider: SmsProvider, apiKey: string): Promise<SmsSetup> {
    try {
      await gateways.verifyApiKey(provider, apiKey);
    } catch (error) {
      if (error instanceof gateways.GatewayError && error.status === 401) {
        throw rejection(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'SMS_KEY_REJECTED',
          'The gateway did not accept this key',
        );
      }
      throw rejection(
        HttpStatus.BAD_GATEWAY,
        'SMS_GATEWAY_FAILED',
        'The gateway could not be reached',
        [errorText(error)],
      );
    }
    await this.prisma.$transaction(async (tx) => {
      const data = {
        apiKeyEncrypted: this.cipher.encrypt(apiKey),
        keyHint: apiKey.slice(-4),
        connectedById: actor.id,
        connectedAt: new Date(),
      };
      await tx.smsGateway.upsert({
        where: { provider },
        create: { provider, ...data },
        update: data,
      });
      // The key itself never goes into the audit log.
      await this.audit.record(
        {
          action: 'sms.gateway_connected',
          actorUserId: actor.id,
          entityType: 'sms_gateway',
          after: { provider, keyHint: data.keyHint },
        },
        tx,
      );
    });
    return this.setup();
  }

  async disconnect(actor: AuthUser, provider: SmsProvider): Promise<SmsSetup> {
    await this.prisma.$transaction(async (tx) => {
      const removed = await tx.smsGateway.deleteMany({ where: { provider } });
      if (removed.count > 0) {
        await this.audit.record(
          {
            action: 'sms.gateway_disconnected',
            actorUserId: actor.id,
            entityType: 'sms_gateway',
            before: { provider },
          },
          tx,
        );
      }
    });
    return this.setup();
  }

  async balance(provider: SmsProvider): Promise<SmsBalance> {
    const apiKey = await this.keyOf(provider);
    if (!apiKey) {
      throw rejection(HttpStatus.CONFLICT, 'SMS_NOT_CONNECTED', 'This gateway has no key yet');
    }
    try {
      const { amount, currency } = await gateways.getBalance(provider, apiKey);
      return { amount, currency };
    } catch (error) {
      throw rejection(
        HttpStatus.BAD_GATEWAY,
        'SMS_GATEWAY_FAILED',
        'The gateway could not be reached',
        [errorText(error)],
      );
    }
  }

  // Templates

  async templates(): Promise<SmsTemplateList> {
    const rows = await this.prisma.smsTemplate.findMany();
    const people = await this.people(rows.map((row) => row.updatedById));
    return {
      templates: SMS_EVENTS.map((event): SmsTemplate => {
        const row = rows.find((entry) => entry.event === event);
        const def = smsTemplateDef(event);
        return row
          ? {
              event,
              enabled: row.enabled,
              body: row.body,
              isDefault: false,
              updatedAt: row.updatedAt.toISOString(),
              updatedBy: people.get(row.updatedById) ?? null,
            }
          : {
              event,
              enabled: def.defaultEnabled,
              body: def.defaultBody,
              isDefault: true,
              updatedAt: null,
              updatedBy: null,
            };
      }),
    };
  }

  async saveTemplate(
    actor: AuthUser,
    event: SmsEvent,
    input: SaveSmsTemplateInput,
  ): Promise<SmsTemplateList> {
    const before = (await this.templates()).templates.find((entry) => entry.event === event);
    await this.prisma.$transaction(async (tx) => {
      const data = { enabled: input.enabled, body: input.body, updatedById: actor.id };
      await tx.smsTemplate.upsert({ where: { event }, create: { event, ...data }, update: data });
      await this.audit.record(
        {
          action: 'sms.template',
          actorUserId: actor.id,
          entityType: 'sms_template',
          before: before ? { event, enabled: before.enabled, body: before.body } : undefined,
          after: { event, enabled: input.enabled, body: input.body },
        },
        tx,
      );
    });
    return this.templates();
  }

  // The log

  async messages(query: SmsMessageQuery): Promise<SmsMessagePage> {
    const where: Prisma.SmsMessageWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.event ? { event: query.event } : {}),
      ...(query.customerId ? { customerId: query.customerId } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.smsMessage.findMany({
        where,
        select: SELECT,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...toOffset(query),
      }),
      this.prisma.smsMessage.count({ where }),
    ]);
    const people = await this.people(
      rows.flatMap((row) => (row.createdById ? [row.createdById] : [])),
    );
    return toPage(
      rows.map((row) => this.present(row, people)),
      total,
      query,
    );
  }

  async message(id: string): Promise<SmsMessage> {
    const row = await this.prisma.smsMessage.findUnique({ where: { id }, select: SELECT });
    if (!row) {
      throw notFound();
    }
    const people = await this.people(row.createdById ? [row.createdById] : []);
    return this.present(row, people);
  }

  // Sending

  /** A test message to any number, tried at once so the result shows straight away. */
  async test(actor: AuthUser, to: string, body: string): Promise<SmsMessage> {
    const phone = normalizeBdPhone(to);
    if (!phone) {
      throw rejection(HttpStatus.BAD_REQUEST, 'SMS_BAD_NUMBER', 'Not a Bangladeshi mobile number');
    }
    await this.assertConnected();
    const id = await this.log({ event: 'test', phone, body, actorId: actor.id }, { now: true });
    return this.message(id);
  }

  /** The same text again, as a new message. */
  async resend(actor: AuthUser, id: string): Promise<SmsMessage> {
    const row = await this.prisma.smsMessage.findUnique({
      where: { id },
      select: {
        event: true,
        phoneEncrypted: true,
        body: true,
        customerId: true,
        saleId: true,
        paymentId: true,
      },
    });
    if (!row) {
      throw notFound();
    }
    await this.assertReady();
    const next = await this.log(
      {
        event: SMS_EVENTS.find((event) => event === row.event) ?? 'test',
        phone: this.cipher.decrypt(row.phoneEncrypted),
        body: row.body,
        customerId: row.customerId,
        saleId: row.saleId,
        paymentId: row.paymentId,
        actorId: actor.id,
      },
      { now: true },
    );
    return this.message(next);
  }

  /** The reminder a customer would get now, for the screen to show before sending. */
  async reminderText(customerId: string): Promise<string> {
    const vars = await this.customerVars(customerId);
    const template = await this.templateFor('reminder');
    return renderSms(template.body, vars);
  }

  /**
   * Reminds a customer of what they owe, sent by a person. Only someone who
   * manages SMS may change the wording; everyone else sends the template, so
   * the shop's sender name cannot carry anything else. One reminder per
   * customer per REMINDER_GAP_HOURS, whoever sends it.
   */
  async remind(actor: AuthUser, customerId: string, body: string | null): Promise<SmsMessage> {
    await this.assertReady();
    const customer = await this.prisma.customer.findUnique({
      where: { id: customerId },
      select: { phoneEncrypted: true },
    });
    if (!customer) {
      throw rejection(HttpStatus.NOT_FOUND, 'CUSTOMER_NOT_FOUND', 'No such customer');
    }
    const recent = await this.prisma.smsMessage.count({
      where: {
        customerId,
        event: 'reminder',
        status: { notIn: ['FAILED', 'SKIPPED'] },
        createdAt: { gt: new Date(Date.now() - REMINDER_GAP_HOURS * 3_600_000) },
      },
    });
    if (recent > 0) {
      throw rejection(
        HttpStatus.TOO_MANY_REQUESTS,
        'SMS_REMINDER_TOO_SOON',
        'This customer was reminded a short while ago',
        [String(REMINDER_GAP_HOURS)],
      );
    }
    const mayWrite = hasGlobalPermission(actor, PERMISSIONS.SMS_MANAGE);
    const text = mayWrite && body ? body : await this.reminderText(customerId);
    const id = await this.log(
      {
        event: 'reminder',
        phone: this.cipher.decrypt(customer.phoneEncrypted),
        body: text,
        customerId,
        actorId: actor.id,
      },
      { now: true },
    );
    return this.message(id);
  }

  /**
   * After a sale to a known customer: the credit message if part is owed,
   * else the thank-you, each only when switched on. Never throws: a sale
   * stands whatever happens to its SMS.
   */
  async afterSale(saleId: string): Promise<void> {
    try {
      const settings = await this.settings.smsSettings();
      if (!settings.enabled) {
        return;
      }
      const sale = await this.prisma.sale.findUnique({
        where: { id: saleId },
        select: {
          number: true,
          total: true,
          customerId: true,
          location: { select: { name: true } },
          payments: { select: { method: true, amount: true } },
          customer: { select: { phoneEncrypted: true } },
        },
      });
      if (!sale?.customerId || !sale.customer) {
        return;
      }
      const credit = sale.payments.find((payment) => payment.method === 'CREDIT')?.amount ?? null;
      const event: SmsEvent = credit ? 'credit_sale' : 'sale';
      const template = await this.templateFor(event);
      if (!template.enabled) {
        return;
      }
      const vars: SmsVars = {
        ...(await this.customerVars(sale.customerId)),
        invoice_no: sale.number,
        total: smsAmount(sale.total.toFixed(2)),
        paid: smsAmount(sale.total.minus(credit ?? 0).toFixed(2)),
        credit: credit ? smsAmount(credit.toFixed(2)) : '',
        store_name: sale.location.name,
      };
      await this.log({
        event,
        phone: this.cipher.decrypt(sale.customer.phoneEncrypted),
        body: renderSms(template.body, vars),
        customerId: sale.customerId,
        saleId,
      });
    } catch (error) {
      this.logger.warn(`SMS after sale ${saleId} not sent: ${errorText(error)}`);
    }
  }

  /** After a customer pays toward what they owe, when switched on. Never throws. */
  async afterPayment(paymentId: string): Promise<void> {
    try {
      const settings = await this.settings.smsSettings();
      const template = await this.templateFor('payment');
      if (!settings.enabled || !template.enabled) {
        return;
      }
      const payment = await this.prisma.customerPayment.findUnique({
        where: { id: paymentId },
        select: {
          number: true,
          amount: true,
          customerId: true,
          location: { select: { name: true } },
          customer: { select: { phoneEncrypted: true } },
        },
      });
      if (!payment) {
        return;
      }
      const vars: SmsVars = {
        ...(await this.customerVars(payment.customerId)),
        amount: smsAmount(payment.amount.toFixed(2)),
        payment_no: payment.number,
        store_name: payment.location.name,
      };
      await this.log({
        event: 'payment',
        phone: this.cipher.decrypt(payment.customer.phoneEncrypted),
        body: renderSms(template.body, vars),
        customerId: payment.customerId,
        paymentId,
      });
    } catch (error) {
      this.logger.warn(`SMS after payment ${paymentId} not sent: ${errorText(error)}`);
    }
  }

  /**
   * Writes the message to the log, then sends it: by a background job, or at
   * once when asked (`now`) or when jobs do not run here. Returns the log id.
   */
  private async log(outgoing: Outgoing, options: { now?: boolean } = {}): Promise<string> {
    const settings = await this.settings.smsSettings();
    const provider = settings.provider;
    const connected = Boolean(await this.keyOf(provider));
    const length = countSegments(outgoing.body);
    const created = await this.prisma.smsMessage.create({
      data: {
        event: outgoing.event,
        phoneEncrypted: this.cipher.encrypt(outgoing.phone),
        phoneLast4: outgoing.phone.slice(-4),
        body: outgoing.body,
        segments: Math.max(1, length.segments),
        encoding: length.encoding,
        // Without a key the message is only kept, so nothing is lost while setting up.
        status: connected ? 'QUEUED' : 'LOGGED',
        provider: connected ? provider : null,
        senderId: settings.senderId || null,
        testMode: connected && settings.testMode,
        customerId: outgoing.customerId ?? null,
        saleId: outgoing.saleId ?? null,
        paymentId: outgoing.paymentId ?? null,
        createdById: outgoing.actorId ?? null,
      },
      select: { id: true },
    });
    if (!connected) {
      return created.id;
    }
    if (
      outgoing.customerId &&
      outgoing.event !== 'test' &&
      !(await this.underDailyLimit(outgoing.customerId))
    ) {
      await this.finish(created.id, 'SKIPPED', 'Daily SMS limit for this customer reached');
      return created.id;
    }
    if (options.now) {
      await this.attempt(created.id);
    } else if (this.jobs.running) {
      await this.jobs.send(SMS_SEND_QUEUE, { id: created.id });
    } else {
      // No queue in this process: send in the background, never holding up the caller.
      void this.attempt(created.id).catch((error: unknown) =>
        this.logger.warn(`SMS ${created.id} not sent: ${errorText(error)}`),
      );
    }
    return created.id;
  }

  /** One try at the gateway. A temporary failure is tried again later by the queue. */
  async attempt(id: string): Promise<void> {
    const row = await this.prisma.smsMessage.findUnique({
      where: { id },
      select: {
        status: true,
        provider: true,
        senderId: true,
        testMode: true,
        phoneEncrypted: true,
        body: true,
        attempts: true,
      },
    });
    if (!row || (row.status !== 'QUEUED' && row.status !== 'RETRY') || !isProvider(row.provider)) {
      return;
    }
    const attempts = row.attempts + 1;
    const apiKey = await this.keyOf(row.provider);
    if (!apiKey) {
      await this.finish(id, 'FAILED', 'The gateway key was removed', attempts);
      return;
    }
    try {
      const result = await gateways.dispatch(row.provider, {
        apiKey,
        phone: this.cipher.decrypt(row.phoneEncrypted),
        senderId: row.senderId ?? '',
        message: row.body,
        check: row.testMode,
      });
      await this.prisma.smsMessage.update({
        where: { id },
        data: {
          status: result.validated ? 'VALIDATED' : 'SENT',
          error: null,
          attempts,
          sentAt: new Date(),
          gatewayMessageId: result.messageId,
          gatewayResponse: gateways.truncateJson(result.raw),
        },
      });
      if (!result.validated && result.messageId && SMS_DELIVERY_REPORTS.includes(row.provider)) {
        await this.jobs.send(SMS_STATUS_QUEUE, { id }, { startAfter: 60 });
      }
    } catch (error) {
      const retry =
        error instanceof gateways.GatewayError && error.retryable && attempts < MAX_ATTEMPTS;
      await this.prisma.smsMessage.update({
        where: { id },
        data: {
          status: retry ? 'RETRY' : 'FAILED',
          error: errorText(error),
          attempts,
          gatewayResponse:
            error instanceof gateways.GatewayError ? gateways.truncateJson(error.body) : null,
        },
      });
      if (retry) {
        await this.jobs.send(SMS_SEND_QUEUE, { id }, { startAfter: 60 * attempts });
      }
    }
  }

  /** Asks the gateway whether a sent message reached the phone. */
  async checkDelivery(id: string): Promise<void> {
    const row = await this.prisma.smsMessage.findUnique({
      where: { id },
      select: { status: true, provider: true, gatewayMessageId: true, sentAt: true },
    });
    if (
      !row ||
      row.status !== 'SENT' ||
      !row.gatewayMessageId ||
      (row.provider !== 'smsgat' && row.provider !== 'alpha')
    ) {
      return;
    }
    const apiKey = await this.keyOf(row.provider);
    if (!apiKey) {
      return;
    }
    try {
      const { state } = await gateways.getDeliveryStatus(
        row.provider,
        apiKey,
        row.gatewayMessageId,
      );
      if (state === 'delivered') {
        await this.prisma.smsMessage.update({
          where: { id },
          data: { status: 'DELIVERED', deliveredAt: new Date() },
        });
        return;
      }
      if (state === 'failed') {
        await this.finish(id, 'FAILED', 'The operator could not deliver it');
        return;
      }
    } catch {
      // Asked again below.
    }
    const minutes = row.sentAt ? (Date.now() - row.sentAt.getTime()) / 60_000 : 0;
    if (minutes < 60 * STATUS_CHECKS) {
      await this.jobs.send(SMS_STATUS_QUEUE, { id }, { startAfter: 60 * 10 });
    }
  }

  // Helpers

  private idOf(data: unknown): string | null {
    return typeof data === 'object' && data !== null && 'id' in data && typeof data.id === 'string'
      ? data.id
      : null;
  }

  /** SMS switched on and its gateway connected: what sending by hand needs. */
  private async assertReady(): Promise<void> {
    const settings = await this.settings.smsSettings();
    if (!settings.enabled) {
      throw rejection(HttpStatus.CONFLICT, 'SMS_OFF', 'SMS is switched off in SMS settings');
    }
    await this.assertConnected();
  }

  private async assertConnected(): Promise<void> {
    const settings = await this.settings.smsSettings();
    if (!(await this.keyOf(settings.provider))) {
      throw rejection(HttpStatus.CONFLICT, 'SMS_NOT_CONNECTED', 'The SMS gateway has no key yet');
    }
  }

  private async keyOf(provider: SmsProvider): Promise<string | null> {
    const row = await this.prisma.smsGateway.findUnique({
      where: { provider },
      select: { apiKeyEncrypted: true },
    });
    return row ? this.cipher.decrypt(row.apiKeyEncrypted) : null;
  }

  private async templateFor(event: SmsEvent): Promise<{ enabled: boolean; body: string }> {
    const row = await this.prisma.smsTemplate.findUnique({ where: { event } });
    const def = SMS_TEMPLATE_DEFS.find((entry) => entry.event === event) ?? smsTemplateDef(event);
    return row
      ? { enabled: row.enabled, body: row.body }
      : { enabled: def.defaultEnabled, body: def.defaultBody };
  }

  /** The variables every customer message can use. */
  private async customerVars(customerId: string): Promise<SmsVars> {
    const [customer, balance, business] = await Promise.all([
      this.prisma.customer.findUnique({ where: { id: customerId }, select: { name: true } }),
      this.prisma.customerLedgerEntry.aggregate({ where: { customerId }, _sum: { amount: true } }),
      this.settings.businessProfile(),
    ]);
    const fullName = customer?.name ?? '';
    const due = balance._sum.amount ?? new Prisma.Decimal(0);
    return {
      name: fullName.split(/\s+/)[0] ?? fullName,
      full_name: fullName,
      due: smsAmount(due.toFixed(2)),
      date: new Intl.DateTimeFormat('en-GB', {
        day: 'numeric',
        month: 'short',
        timeZone: 'Asia/Dhaka',
      }).format(new Date()),
      shop_name: business.name,
      shop_phone: business.phone,
    };
  }

  private async underDailyLimit(customerId: string): Promise<boolean> {
    const sent = await this.prisma.smsMessage.count({
      where: {
        customerId,
        createdAt: { gt: new Date(Date.now() - 24 * 60 * 60_000) },
        status: { notIn: ['SKIPPED', 'LOGGED'] },
      },
    });
    return sent <= MAX_PER_CUSTOMER_DAY;
  }

  private async finish(id: string, status: SmsStatus, error: string, attempts?: number) {
    await this.prisma.smsMessage.update({
      where: { id },
      data: { status, error, ...(attempts === undefined ? {} : { attempts }) },
    });
  }

  private present(row: Row, people: Map<string, { id: string; fullName: string }>): SmsMessage {
    return {
      id: row.id,
      event: (['test', ...SMS_EVENTS] as const).find((event) => event === row.event) ?? 'test',
      phone: this.cipher.decrypt(row.phoneEncrypted),
      body: row.body,
      segments: row.segments,
      encoding: row.encoding === 'UNICODE' ? 'UNICODE' : 'GSM',
      status: this.statusOf(row.status),
      provider: isProvider(row.provider) ? row.provider : null,
      senderId: row.senderId,
      testMode: row.testMode,
      error: row.error,
      attempts: row.attempts,
      customer: row.customer,
      sale: row.sale,
      payment: row.payment,
      sentBy: (row.createdById && people.get(row.createdById)) || null,
      createdAt: row.createdAt.toISOString(),
      sentAt: row.sentAt?.toISOString() ?? null,
      deliveredAt: row.deliveredAt?.toISOString() ?? null,
    };
  }

  private statusOf(value: string): SmsStatus {
    const statuses: readonly SmsStatus[] = [
      'QUEUED',
      'RETRY',
      'SENT',
      'DELIVERED',
      'FAILED',
      'SKIPPED',
      'VALIDATED',
      'LOGGED',
    ];
    return statuses.find((status) => status === value) ?? 'FAILED';
  }

  private async people(ids: string[]) {
    const unique = [...new Set(ids)];
    if (unique.length === 0) {
      return new Map<string, { id: string; fullName: string }>();
    }
    const rows = await this.prisma.user.findMany({
      where: { id: { in: unique } },
      select: { id: true, fullName: true },
    });
    return new Map(rows.map((row) => [row.id, row]));
  }
}
