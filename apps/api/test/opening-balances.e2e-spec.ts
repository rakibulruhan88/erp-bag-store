import {
  apiErrorSchema,
  balanceSheetPreviewSchema,
  balanceSheetResultSchema,
  customerSchema,
  PERMISSIONS,
} from '@bag-erp/shared';
import request from 'supertest';
import writeXlsxFile from 'write-excel-file/node';
import { createLocation, signIn } from './support/actors.js';
import { createTestApp, createUser, resetDatabase, type TestApp } from './support/app.js';

const P = PERMISSIONS;

const sheet = (rows: Array<Array<string | number | null>>): Promise<Buffer> =>
  writeXlsxFile(
    rows.map((row) =>
      row.map((value) =>
        value === null
          ? null
          : typeof value === 'number'
            ? { value, type: Number }
            : { value, type: String },
      ),
    ),
  ).toBuffer();

const CUSTOMER_TITLES = [
  'Name',
  'Phone',
  'Type',
  'Address',
  'Owes',
  'Credit limit',
  'Credit days',
  'Note',
];

describe('Opening balances from a spreadsheet', () => {
  let context: TestApp;
  let office: string;
  const http = () => request(context.app.getHttpServer());
  const reasonOf = (body: unknown) => apiErrorSchema.parse(body).reason;
  const send = (path: string, cookie: string, file: Buffer) =>
    http()
      .post(`/api/v1/opening-balances/${path}`)
      .set('Cookie', cookie)
      .attach('file', file, { filename: 'balances.xlsx' });

  beforeAll(async () => {
    context = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(context.prisma);
    await createUser(context.prisma, {
      username: 'office',
      permissions: [
        P.CUSTOMER_MANAGE,
        P.CUSTOMER_VIEW,
        P.CREDIT_GIVE,
        P.CREDIT_LIMIT,
        P.PURCHASE_ORDER,
        P.PURCHASE_VIEW,
        P.SUPPLIER_PAY,
      ],
      locationId: null,
    });
    office = await signIn(context.app, 'office');
  });

  afterAll(async () => {
    await context.app.close();
  });

  it('adds every customer with what they owe, or nothing if one row is wrong', async () => {
    const good = [
      CUSTOMER_TITLES,
      ['Karim Traders', '+880 1712-345678', 'Wholesale', 'Gulistan', '১২,৫০০', 20000, 30, null],
      ['Rahima Begum', '01812345678', null, null, null, null, null, 'Regular'],
    ];
    const wrong = await sheet([
      ...good,
      ['Twice', '01712345678', null, null, 'abc', null, 400, null],
      ['', '0171', 'Shop', null, null, null, null, null],
    ]);
    const checked = balanceSheetPreviewSchema.parse(
      (await send('customers/preview', office, wrong).expect(200)).body,
    );
    expect(checked.issues.map((issue) => `${issue.row}:${issue.issue}`)).toEqual([
      '4:DUPLICATE_PHONE',
      '4:INVALID_AMOUNT',
      '4:INVALID_DAYS',
      '5:REQUIRED',
      '5:INVALID_PHONE',
      '5:INVALID_TYPE',
    ]);
    expect(reasonOf((await send('customers', office, wrong).expect(422)).body)).toBe(
      'IMPORT_HAS_ISSUES',
    );
    expect(await context.prisma.customer.count()).toBe(0);

    const file = await sheet(good);
    const preview = balanceSheetPreviewSchema.parse(
      (await send('customers/preview', office, file).expect(200)).body,
    );
    expect(preview).toMatchObject({ rows: 2, withBalance: 1, total: '12500.00', issueCount: 0 });
    const result = balanceSheetResultSchema.parse(
      (await send('customers', office, file).expect(200)).body,
    );
    expect(result).toEqual({ created: 2, total: '12500.00' });

    const karim = await context.prisma.customer.findFirstOrThrow({
      where: { name: 'Karim Traders' },
    });
    const read = customerSchema.parse(
      (await http().get(`/api/v1/customers/${karim.id}`).set('Cookie', office).expect(200)).body,
    );
    expect(read).toMatchObject({
      phone: '01712345678',
      kind: 'WHOLESALE',
      balance: '12500.00',
      creditLimit: '20000.00',
      creditDays: 30,
    });

    // The same people again: their phones are taken now.
    const again = balanceSheetPreviewSchema.parse(
      (await send('customers/preview', office, file).expect(200)).body,
    );
    expect(again.issues.map((issue) => issue.issue)).toEqual(['PHONE_TAKEN', 'PHONE_TAKEN']);
  });

  it('adds suppliers with what is owed to them, due already', async () => {
    const file = await sheet([
      ['Name', 'Phone', 'Address', 'Payment days', 'We owe', 'Note'],
      ['Padma Bag House', '01911000000', 'Chawkbazar', 15, '45000', null],
      ['Meghna Zippers', null, null, null, null, null],
    ]);
    const result = balanceSheetResultSchema.parse(
      (await send('suppliers', office, file).expect(200)).body,
    );
    expect(result).toEqual({ created: 2, total: '45000.00' });
    const suppliers = await context.prisma.supplier.findMany({ orderBy: { code: 'asc' } });
    expect(suppliers.map((supplier) => [supplier.code, supplier.paymentTermDays])).toEqual([
      ['SUP-0001', 15],
      ['SUP-0002', 0],
    ]);
    const owed = await context.prisma.supplierLedgerEntry.aggregate({ _sum: { amount: true } });
    expect(owed._sum.amount?.toFixed(2)).toBe('45000.00');
  });

  it('is for the whole business, not one store', async () => {
    const s1 = await createLocation(context.prisma, 'S1');
    await createUser(context.prisma, {
      username: 'storemanager',
      permissions: [P.CUSTOMER_MANAGE, P.CREDIT_GIVE, P.PURCHASE_ORDER],
      locationId: s1.id,
    });
    const store = await signIn(context.app, 'storemanager');
    await http()
      .get('/api/v1/opening-balances/customers/template')
      .set('Cookie', store)
      .expect(403);
    await send('suppliers', store, await sheet([['Name'], ['X Y']])).expect(403);
    await http()
      .get('/api/v1/opening-balances/customers/template')
      .set('Cookie', office)
      .expect(200);
  });
});
