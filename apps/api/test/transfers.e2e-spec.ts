import {
  adjustmentSchema,
  apiErrorSchema,
  countSheetResultSchema,
  dataTransferPageSchema,
  openingSheetPreviewSchema,
  PERMISSIONS,
  productUpdatePreviewSchema,
  productUpdateResultSchema,
  stockCountSchema,
  type Permission,
} from '@bag-erp/shared';
import readXlsxFile from 'read-excel-file/node';
import request from 'supertest';
import writeXlsxFile, { type Row } from 'write-excel-file/node';
import { createLocation, signIn, signInWithMfa } from './support/actors.js';
import { createTestApp, createUser, resetDatabase, type TestApp } from './support/app.js';

const {
  CATALOG_VIEW,
  CATALOG_MANAGE,
  PRICE_UPDATE,
  STOCK_VIEW,
  STOCK_ADJUST,
  STOCK_OPENING,
  COST_VIEW,
} = PERMISSIONS;

type Cell = string | number | null;

const asBytes = (response: request.Response, done: (error: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = [];
  response.on('data', (chunk: Buffer) => chunks.push(chunk));
  response.on('end', () => done(null, Buffer.concat(chunks)));
};

/** The first sheet of a workbook as text cells, titles first. */
async function rowsOf(file: Buffer): Promise<string[][]> {
  const sheets = await readXlsxFile<string>(file, { parseNumber: (text) => text });
  return (sheets[0]?.data ?? []).map((row) =>
    row.map((cell) => (cell === null ? '' : String(cell))),
  );
}

const workbook = (rows: Cell[][], sheet = 'Products'): Promise<Buffer> =>
  writeXlsxFile([{ sheet, data: rows as Row[] }]).toBuffer();

describe('Spreadsheets in and out', () => {
  let context: TestApp;
  const http = () => request(context.app.getHttpServer());
  const reasonOf = (body: unknown) => apiErrorSchema.parse(body).reason;

  let s1: string;
  let black: string;
  let blue: string;
  let headOffice: string;
  let editor: string;
  let counter: string;

  const user = async (
    username: string,
    permissions: Permission[],
    locationId: string | null,
    mfa = false,
  ) => {
    await createUser(context.prisma, { username, permissions, locationId });
    return mfa ? signInWithMfa(context.app, username) : signIn(context.app, username);
  };
  const download = async (path: string, cookie: string, query: object = {}) =>
    (
      await http()
        .get(`/api/v1/${path}`)
        .query(query)
        .set('Cookie', cookie)
        .buffer(true)
        .parse(asBytes)
        .expect(200)
    ).body as Buffer;
  const upload = (path: string, file: Buffer, cookie: string, query: object = {}) =>
    http()
      .post(`/api/v1/${path}`)
      .query(query)
      .set('Cookie', cookie)
      .attach('file', file, { filename: 'sheet.xlsx' });

  beforeAll(async () => {
    context = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(context.prisma);
    s1 = (await createLocation(context.prisma, 'S1')).id;
    const category = await context.prisma.category.create({ data: { name: 'Backpack' } });
    const colours = await Promise.all(
      ['Black', 'Blue'].map((name) =>
        context.prisma.attributeValue.create({ data: { kind: 'COLOR', name } }),
      ),
    );
    const product = await context.prisma.product.create({
      data: {
        code: 'P00001',
        name: 'School Bag',
        categoryId: category.id,
        variants: {
          create: [
            {
              position: 1,
              sku: 'P00001-01',
              retailPrice: 1500,
              wholesalePrice: 1200,
              barcode: '8901000000011',
              colorId: colours[0]?.id,
            },
            { position: 2, sku: 'P00001-02', retailPrice: 1500, colorId: colours[1]?.id },
          ],
        },
      },
      include: { variants: { orderBy: { position: 'asc' } } },
    });
    [black, blue] = product.variants.map((variant) => variant.id) as [string, string];

    headOffice = await user(
      'headoffice',
      [
        CATALOG_VIEW,
        CATALOG_MANAGE,
        PRICE_UPDATE,
        STOCK_VIEW,
        STOCK_ADJUST,
        STOCK_OPENING,
        COST_VIEW,
      ],
      null,
      true,
    );
    editor = await user('editor', [CATALOG_VIEW, CATALOG_MANAGE], null);
    counter = await user('counter', [STOCK_VIEW, STOCK_ADJUST], s1);
  });

  afterAll(async () => {
    await context.app.close();
  });

  describe('catalogue and product updates', () => {
    it('exports the catalogue, and takes it back edited', async () => {
      const rows = await rowsOf(await download('catalog/export/catalogue', headOffice));
      const titles = rows[0] ?? [];
      expect(titles.slice(0, 2)).toEqual(['SKU', 'Product name']);
      expect(rows).toHaveLength(3);

      const sku = titles.indexOf('SKU');
      const retail = titles.indexOf('Retail price');
      const barcode = titles.indexOf('Barcode');
      const edited = rows.map((row, index) => {
        if (index === 0 || row[sku] !== 'P00001-02') {
          return row;
        }
        const copy = [...row];
        copy[retail] = '1650';
        copy[barcode] = '8901000000028';
        return copy;
      });
      const file = await workbook(edited);

      const preview = productUpdatePreviewSchema.parse(
        (await upload('catalog/import/update/preview', file, headOffice).expect(200)).body,
      );
      expect(preview).toMatchObject({
        rows: 2,
        variants: 1,
        changeCount: 2,
        issueCount: 0,
        changesPrices: true,
        ignoredColumns: [],
      });
      expect(preview.changes).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            sku: 'P00001-02',
            field: 'retailPrice',
            from: '1500.00',
            to: '1650.00',
          }),
          expect.objectContaining({
            sku: 'P00001-02',
            field: 'barcode',
            from: null,
            to: '8901000000028',
          }),
        ]),
      );

      const result = productUpdateResultSchema.parse(
        (await upload('catalog/import/update', file, headOffice).expect(200)).body,
      );
      expect(result).toEqual({ variants: 1, prices: 1, barcodes: 1 });
      const after = await context.prisma.productVariant.findUniqueOrThrow({ where: { id: blue } });
      expect(after.retailPrice.toFixed(2)).toBe('1650.00');
      expect(after.barcode).toBe('8901000000028');
      const history = await context.prisma.priceHistory.findMany({ where: { variantId: blue } });
      expect(history).toHaveLength(1);
      expect(history[0]?.reason).toMatch(/^Excel update/);

      // The black bag, unchanged in the sheet, is untouched.
      const untouched = await context.prisma.productVariant.findUniqueOrThrow({
        where: { id: black },
      });
      expect(untouched.retailPrice.toFixed(2)).toBe('1500.00');
    });

    it('lists every problem and changes nothing', async () => {
      const file = await workbook([
        ['SKU', 'Retail price', 'Wholesale price', 'Barcode'],
        ['P00009-01', '100', null, null],
        ['P00001-02', '1000', '1100', null],
        ['P00001-02', '900', null, null],
        ['P00001-01', null, null, 'abc def'],
      ]);
      const preview = productUpdatePreviewSchema.parse(
        (await upload('catalog/import/update/preview', file, headOffice).expect(200)).body,
      );
      expect(preview.issues.map((issue) => [issue.row, issue.issue])).toEqual([
        [2, 'UNKNOWN_ITEM'],
        [3, 'WHOLESALE_ABOVE_RETAIL'],
        [4, 'DUPLICATE_ITEM'],
        [5, 'INVALID_BARCODE'],
      ]);
      const refused = await upload('catalog/import/update', file, headOffice).expect(422);
      expect(reasonOf(refused.body)).toBe('IMPORT_HAS_ISSUES');
      expect(await context.prisma.priceHistory.count()).toBe(0);
    });

    it('refuses a barcode another item has', async () => {
      const file = await workbook([
        ['SKU', 'Barcode'],
        ['P00001-02', '8901000000011'],
      ]);
      const preview = productUpdatePreviewSchema.parse(
        (await upload('catalog/import/update/preview', file, headOffice).expect(200)).body,
      );
      expect(preview.issues.map((issue) => issue.issue)).toEqual(['BARCODE_TAKEN']);
    });

    it('needs the price permission only to change prices', async () => {
      const barcodes = await workbook([
        ['SKU', 'Barcode'],
        ['P00001-02', '8901000000028'],
      ]);
      expect(
        productUpdateResultSchema.parse(
          (await upload('catalog/import/update', barcodes, editor).expect(200)).body,
        ),
      ).toEqual({ variants: 1, prices: 0, barcodes: 1 });

      const prices = await workbook([
        ['SKU', 'Retail price'],
        ['P00001-02', '1700'],
      ]);
      await upload('catalog/import/update', prices, editor).expect(403);
    });

    it('exports a price list of what is on sale', async () => {
      await context.prisma.productVariant.update({
        where: { id: blue },
        data: { isActive: false },
      });
      const rows = await rowsOf(await download('catalog/export/price-list', editor));
      expect(rows).toHaveLength(2);
      expect(rows[1]).toEqual(
        expect.arrayContaining(['School Bag', 'Black', 'P00001-01', '8901000000011']),
      );
    });

    it('keeps the history of what went in and out', async () => {
      await download('catalog/export/catalogue', headOffice);
      const file = await workbook([
        ['SKU', 'Barcode'],
        ['P00001-02', '8901000000028'],
      ]);
      await upload('catalog/import/update', file, editor).expect(200);
      const page = dataTransferPageSchema.parse(
        (await http().get('/api/v1/transfers').set('Cookie', headOffice).expect(200)).body,
      );
      expect(page.items.map((item) => [item.direction, item.kind, item.user?.fullName])).toEqual([
        ['IMPORT', 'PRODUCTS_UPDATE', expect.any(String)],
        ['EXPORT', 'CATALOGUE', expect.any(String)],
      ]);
      await http().get('/api/v1/transfers').set('Cookie', counter).expect(403);
    });
  });

  describe('stock sheets', () => {
    const fill = (rows: string[][], column: string, values: Record<string, Cell>) => {
      const titles = rows[0] ?? [];
      const at = titles.indexOf(column);
      const sku = titles.indexOf('SKU');
      return rows.map((row, index): Cell[] => {
        if (index === 0) {
          return row;
        }
        const copy: Cell[] = [...row];
        const value = values[row[sku] ?? ''];
        copy[at] = value === undefined ? null : value;
        return copy;
      });
    };

    it('enters opening stock from a filled sheet', async () => {
      const rows = await rowsOf(
        await download('inventory/sheets/opening', headOffice, { locationId: s1 }),
      );
      expect(rows[0]).toEqual(['SKU', 'Barcode', 'Product', 'Variant', 'Quantity', 'Unit cost']);
      const filled = fill(rows, 'Quantity', { 'P00001-01': 5 });
      const costed = fill(rows, 'Unit cost', { 'P00001-01': '600' }).map((row, index) =>
        index === 0 ? row : [...row.slice(0, 4), filled[index]?.[4] ?? null, row[5] ?? null],
      );
      const file = await workbook(costed, 'Opening stock');

      const preview = openingSheetPreviewSchema.parse(
        (
          await upload('inventory/sheets/opening/preview', file, headOffice, {
            locationId: s1,
          }).expect(200)
        ).body,
      );
      expect(preview).toMatchObject({ lines: 1, units: 5, costedLines: 1, issueCount: 0 });

      const adjustment = adjustmentSchema.parse(
        (await upload('inventory/sheets/opening', file, headOffice, { locationId: s1 }).expect(200))
          .body,
      );
      expect(adjustment).toMatchObject({ reason: 'OPENING', status: 'APPROVED', netQuantity: 5 });
      const level = await context.prisma.stockLevel.findUniqueOrThrow({
        where: { locationId_variantId: { locationId: s1, variantId: black } },
      });
      expect(level.qtyOnHand).toBe(5);
      const variant = await context.prisma.productVariant.findUniqueOrThrow({
        where: { id: black },
      });
      expect(variant.avgCost?.toFixed(2)).toBe('600.00');
    });

    it('refuses an opening sheet with a bad row', async () => {
      const file = await workbook(
        [
          ['SKU', 'Quantity', 'Unit cost'],
          ['P00001-01', 'five', null],
          ['NOPE-1', '3', null],
          ['P00001-02', '2', '12.34567'],
        ],
        'Opening stock',
      );
      const preview = openingSheetPreviewSchema.parse(
        (
          await upload('inventory/sheets/opening/preview', file, headOffice, {
            locationId: s1,
          }).expect(200)
        ).body,
      );
      expect(preview.issues.map((issue) => [issue.row, issue.issue])).toEqual([
        [2, 'INVALID_QUANTITY'],
        [3, 'UNKNOWN_ITEM'],
        [4, 'INVALID_COST'],
      ]);
      await upload('inventory/sheets/opening', file, headOffice, { locationId: s1 }).expect(422);
      expect(await context.prisma.stockLevel.count()).toBe(0);
    });

    it('fills a count from a counted sheet, found by barcode too', async () => {
      const count = stockCountSchema.parse(
        (
          await http()
            .post('/api/v1/inventory/counts')
            .set('Cookie', counter)
            .send({ locationId: s1, note: null })
            .expect(200)
        ).body,
      );
      const rows = await rowsOf(
        await download('inventory/sheets/count', counter, { locationId: s1 }),
      );
      expect(rows[0]).toEqual(['SKU', 'Barcode', 'Product', 'Variant', 'In system', 'Counted']);
      const file = await workbook(
        [
          ['Barcode', 'SKU', 'Counted'],
          ['8901000000011', null, '4'],
          [null, 'P00001-02', '0'],
          [null, 'P00001-02', null],
        ],
        'Count',
      );
      const result = countSheetResultSchema.parse(
        (await upload(`inventory/sheets/count/${count.id}`, file, counter).expect(200)).body,
      );
      expect(result).toEqual({ applied: true, lines: 2, issues: [], issueCount: 0 });

      const after = stockCountSchema.parse(
        (
          await http()
            .get(`/api/v1/inventory/counts/${count.id}`)
            .set('Cookie', counter)
            .expect(200)
        ).body,
      );
      const counted = Object.fromEntries(after.items.map((item) => [item.sku, item.countedQty]));
      expect(counted).toEqual({ 'P00001-01': 4, 'P00001-02': 0 });
    });

    it('applies nothing from a counted sheet with a problem', async () => {
      const count = stockCountSchema.parse(
        (
          await http()
            .post('/api/v1/inventory/counts')
            .set('Cookie', counter)
            .send({ locationId: s1, note: null })
            .expect(200)
        ).body,
      );
      const file = await workbook(
        [
          ['SKU', 'Counted'],
          ['P00001-01', '4'],
          ['P00001-01', '5'],
          ['P00001-02', '-1'],
        ],
        'Count',
      );
      const result = countSheetResultSchema.parse(
        (await upload(`inventory/sheets/count/${count.id}`, file, counter).expect(200)).body,
      );
      expect(result.applied).toBe(false);
      expect(result.issues.map((issue) => [issue.row, issue.issue])).toEqual([
        [3, 'DUPLICATE_ITEM'],
        [4, 'INVALID_QUANTITY'],
      ]);
      expect(await context.prisma.stockCountItem.count()).toBe(0);
    });

    it('keeps sheets to those allowed at the location', async () => {
      await http()
        .get('/api/v1/inventory/sheets/opening')
        .query({ locationId: s1 })
        .set('Cookie', counter)
        .expect(403);
      const elsewhere = (await createLocation(context.prisma, 'S2')).id;
      await http()
        .get('/api/v1/inventory/sheets/count')
        .query({ locationId: elsewhere })
        .set('Cookie', counter)
        .expect(403);
    });
  });
});
