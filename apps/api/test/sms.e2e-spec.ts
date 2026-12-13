import {
  apiErrorSchema,
  customerSchema,
  PERMISSIONS,
  smsMessagePageSchema,
  smsMessageSchema,
  smsPreviewSchema,
  smsSetupSchema,
  smsTemplateListSchema,
  type Permission,
} from '@bag-erp/shared';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { vi } from 'vitest';
import { InventoryService } from '../src/modules/inventory/inventory.service.js';
import { createLocation, signIn, signInWithMfa } from './support/actors.js';
import { createTestApp, createUser, resetDatabase, type TestApp } from './support/app.js';

const P = PERMISSIONS;
const SELLER: Permission[] = [
  P.SALE_CREATE,
  P.SALE_VIEW,
  P.STOCK_VIEW,
  P.CUSTOMER_VIEW,
  P.CUSTOMER_MANAGE,
  P.CREDIT_GIVE,
  P.CUSTOMER_COLLECT,
];
const API_KEY = 'bulk-test-key-7781';

/** What the fake BulkSMSBD answers, by path. */
type Answer = { status?: number; body: string };

describe('SMS', () => {
  let context: TestApp;
  const http = () => request(context.app.getHttpServer());
  const reasonOf = (body: unknown) => apiErrorSchema.parse(body).reason;
  const call = (method: 'get' | 'post' | 'put' | 'delete', path: string, cookie: string) =>
    http()[method](`/api/v1/${path}`).set('Cookie', cookie);

  let s1: string;
  let bag: string;
  let cashier: string;
  let boss: string;
  let calls: URL[];
  let answers: Record<string, Answer>;

  const connect = (key = API_KEY) =>
    call('put', 'sms/gateways/bulksmsbd', boss).send({ apiKey: key });
  const settings = (body: object = {}) =>
    call('put', 'sms/settings', boss).send({
      enabled: true,
      provider: 'bulksmsbd',
      senderId: 'BagHouse',
      testMode: false,
      ...body,
    });
  const addCustomer = (body: object = {}) =>
    call('post', 'customers', cashier)
      .send({
        name: 'Karim Hossain',
        phone: '01712345678',
        address: null,
        note: null,
        kind: 'RETAIL',
        openingBalance: '0',
        ...body,
      })
      .expect(200)
      .then((response) => customerSchema.parse(response.body));
  const sentTo = () => calls.filter((url) => url.pathname.endsWith('/smsapi'));
  const messages = async () =>
    smsMessagePageSchema.parse((await call('get', 'sms/messages', boss).expect(200)).body).items;

  beforeAll(async () => {
    context = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(context.prisma);
    calls = [];
    answers = {
      '/api/getBalanceApi': { body: '{"balance":"250.50"}' },
      '/api/smsapi': { body: '{"response_code":202,"message_id":"m-1","success_message":"ok"}' },
    };
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      calls.push(url);
      const answer = answers[url.pathname] ?? { status: 404, body: 'not found' };
      return new Response(answer.body, { status: answer.status ?? 200 });
    });

    s1 = (await createLocation(context.prisma, 'S1')).id;
    const category = await context.prisma.category.create({ data: { name: 'Backpack' } });
    const product = await context.prisma.product.create({
      data: {
        code: 'P00001',
        name: 'School Bag',
        categoryId: category.id,
        variants: { create: [{ position: 1, sku: 'P00001-01', retailPrice: 2450 }] },
      },
      include: { variants: true },
    });
    bag = product.variants[0]?.id ?? '';
    await context.app.get(InventoryService).post(context.prisma, {
      kind: 'OPENING',
      lines: [{ locationId: s1, variantId: bag, quantity: 10, unitCost: null }],
      actorId: null,
    });
    await context.prisma.setting.create({
      data: {
        key: 'business.profile',
        value: { name: 'Bag House', phone: '01700000000', address: '' },
      },
    });
    await createUser(context.prisma, { username: 'cashier', permissions: SELLER, locationId: s1 });
    cashier = await signIn(context.app, 'cashier');
    await createUser(context.prisma, {
      username: 'boss',
      permissions: [...SELLER, P.SMS_MANAGE],
      locationId: null,
    });
    boss = await signInWithMfa(context.app, 'boss');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await context.app.close();
  });

  describe('setting up', () => {
    it('starts switched off, in test mode, with no gateway connected', async () => {
      const setup = smsSetupSchema.parse((await call('get', 'sms/setup', boss).expect(200)).body);
      expect(setup.settings).toMatchObject({ enabled: false, testMode: true });
      expect(setup.gateways.every((gateway) => !gateway.connected)).toBe(true);
      await call('get', 'sms/setup', cashier).expect(403);
      await settings().expect(200);
    });

    it('keeps a key only after the gateway accepts it, and never in the clear', async () => {
      answers['/api/getBalanceApi'] = {
        body: '{"response_code":1003,"error_message":"Invalid API key"}',
      };
      const refused = await connect('wrong-key-0000').expect(422);
      expect(reasonOf(refused.body)).toBe('SMS_KEY_REJECTED');

      answers['/api/getBalanceApi'] = { body: '{"balance":"250.50"}' };
      const setup = smsSetupSchema.parse((await connect().expect(200)).body);
      expect(setup.gateways.find((gateway) => gateway.provider === 'bulksmsbd')).toMatchObject({
        connected: true,
        keyHint: '7781',
      });
      const row = await context.prisma.smsGateway.findUniqueOrThrow({
        where: { provider: 'bulksmsbd' },
      });
      expect(row.apiKeyEncrypted).not.toContain(API_KEY);
      const audit = await context.prisma.auditLog.findMany({
        where: { action: 'sms.gateway_connected' },
      });
      expect(JSON.stringify(audit)).not.toContain(API_KEY);

      const balance = await call('get', 'sms/gateways/bulksmsbd/balance', boss).expect(200);
      expect(balance.body).toMatchObject({ amount: 250.5, currency: 'BDT' });
    });

    it('lets the texts be changed, and keeps the defaults until then', async () => {
      const before = smsTemplateListSchema.parse(
        (await call('get', 'sms/templates', boss).expect(200)).body,
      );
      expect(before.templates.map((template) => template.event)).toEqual([
        'sale',
        'credit_sale',
        'payment',
        'reminder',
      ]);
      expect(before.templates.every((template) => template.isDefault)).toBe(true);
      const after = smsTemplateListSchema.parse(
        (
          await call('put', 'sms/templates/reminder', boss)
            .send({ enabled: true, body: 'Hi {name}, please pay Tk {due}. {shop_name}' })
            .expect(200)
        ).body,
      );
      expect(after.templates.find((template) => template.event === 'reminder')).toMatchObject({
        isDefault: false,
        body: 'Hi {name}, please pay Tk {due}. {shop_name}',
      });
      await call('put', 'sms/templates/reminder', cashier)
        .send({ enabled: true, body: 'x' })
        .expect(403);
    });
  });

  describe('sending', () => {
    beforeEach(async () => {
      await connect().expect(200);
      await settings().expect(200);
      await call('post', 'shifts', cashier).send({ locationId: s1, openingCash: '0' }).expect(200);
    });

    const sellOnCredit = (customerId: string) =>
      call('post', 'sales', cashier)
        .send({
          idempotencyKey: randomUUID(),
          locationId: s1,
          lines: [{ variantId: bag, quantity: 1, discount: '0' }],
          billDiscount: '0',
          customerId,
          payments: [
            { method: 'CASH', amount: '1450', reference: null },
            { method: 'CREDIT', amount: '1000', reference: null },
          ],
          cashTendered: null,
          expectedTotal: '2450',
          note: null,
        })
        .expect(200);

    it('tells the customer what went on their account after a credit sale', async () => {
      const customer = await addCustomer({ openingBalance: '500' });
      await sellOnCredit(customer.id);
      await vi.waitFor(async () => {
        expect((await messages())[0]?.status).toBe('SENT');
      });
      const [message] = await messages();
      expect(message).toMatchObject({
        event: 'credit_sale',
        phone: '01712345678',
        provider: 'bulksmsbd',
        senderId: 'BagHouse',
        customer: { id: customer.id },
      });
      expect(message?.body).toBe(
        'Dear Karim, Tk 1,000 of invoice INV-00001 is on your account at Bag House. Total due Tk 1,500.',
      );
      const [url] = sentTo();
      expect(url?.searchParams.get('number')).toBe('8801712345678');
      expect(url?.searchParams.get('senderid')).toBe('BagHouse');
      const row = await context.prisma.smsMessage.findFirstOrThrow();
      expect(row.phoneEncrypted).not.toContain('12345678');
    });

    it('thanks the customer for a payment toward what they owe', async () => {
      const customer = await addCustomer({ openingBalance: '2000' });
      await call('post', `customers/${customer.id}/payments`, cashier)
        .send({
          idempotencyKey: randomUUID(),
          locationId: s1,
          method: 'BKASH',
          amount: '500',
          reference: 'TX1',
          note: null,
        })
        .expect(200);
      await vi.waitFor(async () => {
        expect((await messages())[0]?.status).toBe('SENT');
      });
      expect((await messages())[0]?.body).toBe(
        'Dear Karim, we received Tk 500 (CPY-00001). Due now Tk 1,500. Thank you, Bag House.',
      );
    });

    it('sends nothing when SMS is off or the text is switched off', async () => {
      const customer = await addCustomer();
      await call('put', 'sms/templates/credit_sale', boss)
        .send({ enabled: false, body: 'Due {due}' })
        .expect(200);
      await sellOnCredit(customer.id);
      await settings({ enabled: false }).expect(200);
      await call('put', 'sms/templates/credit_sale', boss)
        .send({ enabled: true, body: 'Due {due}' })
        .expect(200);
      await sellOnCredit(customer.id);
      expect(await messages()).toHaveLength(0);
      const off = await call('post', `customers/${customer.id}/reminder`, cashier)
        .send({ body: null })
        .expect(409);
      expect(reasonOf(off.body)).toBe('SMS_OFF');
    });

    it('reminds a customer with the template, at most once in 12 hours', async () => {
      const customer = await addCustomer({ openingBalance: '1200' });
      const preview = smsPreviewSchema.parse(
        (await call('get', `customers/${customer.id}/reminder`, cashier).expect(200)).body,
      );
      expect(preview.body).toBe(
        'Dear Karim, Tk 1,200 is due at Bag House. Please pay when you can. Call 01700000000.',
      );
      // A cashier's own wording is not sent: the shop's name carries only the template.
      const sent = smsMessageSchema.parse(
        (
          await call('post', `customers/${customer.id}/reminder`, cashier)
            .send({ body: 'Click http://example.test to pay' })
            .expect(200)
        ).body,
      );
      expect(sent).toMatchObject({ event: 'reminder', status: 'SENT', attempts: 1 });
      expect(sentTo()[0]?.searchParams.get('message')).toBe(preview.body);

      const again = await call('post', `customers/${customer.id}/reminder`, boss)
        .send({ body: null })
        .expect(429);
      expect(reasonOf(again.body)).toBe('SMS_REMINDER_TOO_SOON');
    });

    it('sends a manager’s own wording', async () => {
      const customer = await addCustomer({ openingBalance: '1200' });
      await call('post', `customers/${customer.id}/reminder`, boss)
        .send({ body: 'Karim bhai, Tk 1,200 baki. Bag House' })
        .expect(200);
      expect(sentTo()[0]?.searchParams.get('message')).toBe('Karim bhai, Tk 1,200 baki. Bag House');
    });

    it('tries again later after a gateway fault, and gives up on a wrong sender ID', async () => {
      const customer = await addCustomer({ openingBalance: '1200' });
      answers['/api/smsapi'] = { status: 503, body: 'busy' };
      const busy = smsMessageSchema.parse(
        (
          await call('post', `customers/${customer.id}/reminder`, cashier)
            .send({ body: null })
            .expect(200)
        ).body,
      );
      expect(busy).toMatchObject({ status: 'RETRY', attempts: 1 });

      answers['/api/smsapi'] = {
        body: '{"response_code":1002,"error_message":"Sender Id/Masking Not Found"}',
      };
      const other = await addCustomer({ phone: '01712345679', openingBalance: '500' });
      const wrong = smsMessageSchema.parse(
        (
          await call('post', `customers/${other.id}/reminder`, cashier)
            .send({ body: null })
            .expect(200)
        ).body,
      );
      expect(wrong.status).toBe('FAILED');
      expect(wrong.error).toContain('Sender Id/Masking Not Found');
    });

    it('only checks the key in test mode, sending nothing', async () => {
      await settings({ testMode: true }).expect(200);
      const tested = smsMessageSchema.parse(
        (
          await call('post', 'sms/test', boss)
            .send({ to: '+880 1812-345678', body: 'Hello' })
            .expect(200)
        ).body,
      );
      expect(tested).toMatchObject({ event: 'test', status: 'VALIDATED', phone: '01812345678' });
      expect(sentTo()).toHaveLength(0);
    });
  });

  it('keeps messages without a key, and refuses a test until one is saved', async () => {
    await settings().expect(200);
    await call('post', 'shifts', cashier).send({ locationId: s1, openingCash: '0' }).expect(200);
    const customer = await addCustomer();
    await call('post', 'sales', cashier)
      .send({
        idempotencyKey: randomUUID(),
        locationId: s1,
        lines: [{ variantId: bag, quantity: 1, discount: '0' }],
        billDiscount: '0',
        customerId: customer.id,
        payments: [{ method: 'CREDIT', amount: '2450', reference: null }],
        cashTendered: null,
        expectedTotal: '2450',
        note: null,
      })
      .expect(200);
    expect((await messages())[0]).toMatchObject({ status: 'LOGGED', provider: null });
    const refused = await call('post', 'sms/test', boss)
      .send({ to: '01812345678', body: 'Hi' })
      .expect(409);
    expect(reasonOf(refused.body)).toBe('SMS_NOT_CONNECTED');
    expect(calls).toHaveLength(0);
  });
});
