import {
  apiErrorSchema,
  categoryListSchema,
  importPreviewSchema,
  importResultSchema,
  PERMISSIONS,
  productPageSchema,
  productSchema,
  variantSearchResultSchema,
} from '@bag-erp/shared';
import request from 'supertest';
import writeXlsxFile, { type Row } from 'write-excel-file/node';
import { createLocation, signIn, signInWithMfa } from './support/actors.js';
import { createTestApp, createUser, resetDatabase, type TestApp } from './support/app.js';

const TITLES = [
  'Product name',
  'Category',
  'Sub-category',
  'Brand',
  'Description',
  'Color',
  'Size',
  'Material',
  'Retail price',
  'Wholesale price',
  'Barcode',
];

type Line = Partial<Record<string, string | number>>;

const workbook = (lines: Line[], titles = TITLES): Promise<Buffer> =>
  writeXlsxFile([
    {
      sheet: 'Products',
      data: [titles, ...lines.map((line): Row => titles.map((title) => line[title] ?? null))],
    },
  ]).toBuffer();

const asBytes = (response: request.Response, done: (error: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = [];
  response.on('data', (chunk: Buffer) => chunks.push(chunk));
  response.on('end', () => done(null, Buffer.concat(chunks)));
};

describe('Product import', () => {
  let context: TestApp;
  let manager: string;
  const http = () => request(context.app.getHttpServer());
  const reasonOf = (body: unknown) => apiErrorSchema.parse(body).reason;

  const preview = (file: Buffer, cookie = manager) =>
    http()
      .post('/api/v1/catalog/import/preview')
      .set('Cookie', cookie)
      .attach('file', file, { filename: 'products.xlsx' });
  const commit = (file: Buffer, cookie = manager) =>
    http()
      .post('/api/v1/catalog/import')
      .set('Cookie', cookie)
      .attach('file', file, { filename: 'products.xlsx' });

  const bag: Line = { 'Product name': 'School Bag', Category: 'Backpack', 'Retail price': 1500 };

  beforeAll(async () => {
    context = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(context.prisma);
    await createUser(context.prisma, {
      username: 'manager',
      permissions: [PERMISSIONS.CATALOG_VIEW, PERMISSIONS.CATALOG_MANAGE],
    });
    manager = await signInWithMfa(context.app, 'manager');
  });

  afterAll(async () => {
    await context.app.close();
  });

  it('gives an example file that imports cleanly as it is', async () => {
    const download = await http()
      .get('/api/v1/catalog/import/template')
      .set('Cookie', manager)
      .buffer()
      .parse(asBytes)
      .expect(200);
    expect(download.headers['content-disposition']).toContain('product-import-example.xlsx');
    const example = download.body as Buffer;

    const checked = importPreviewSchema.parse((await preview(example).expect(200)).body);
    expect(checked).toMatchObject({ products: 3, variants: 6, issueCount: 0, ignoredColumns: [] });
    expect(checked.toCreate).toMatchObject({
      categories: ['Backpack', 'Office Bag', 'Travel'],
      subCategories: ['Backpack › School'],
      brands: ['Padma'],
      colors: ['Black', 'Blue', 'Brown'],
    });

    const done = importResultSchema.parse((await commit(example).expect(200)).body);
    expect(done).toEqual({ products: 3, variants: 6 });
  });

  it('previews without saving anything', async () => {
    await preview(await workbook([bag, { ...bag, Color: 'Red' }])).expect(200);

    expect(await context.prisma.product.count()).toBe(0);
    expect(await context.prisma.category.count()).toBe(0);
  });

  it('creates products, variants, prices and the lists they need', async () => {
    const file = await workbook([
      {
        ...bag,
        'Sub-category': 'School',
        Brand: 'Padma',
        Color: 'Black',
        Size: 'Large',
        'Wholesale price': 1200,
      },
      { 'Product name': 'School Bag', Color: 'Black', Size: 'Medium', 'Retail price': '1,400' },
      {
        'Product name': 'Leather Wallet',
        Category: 'Wallet',
        Material: 'Leather',
        'Retail price': 900,
        Barcode: '8901234567890',
      },
    ]);

    expect(importResultSchema.parse((await commit(file).expect(200)).body)).toEqual({
      products: 2,
      variants: 3,
    });

    const page = productPageSchema.parse(
      (await http().get('/api/v1/catalog/products').set('Cookie', manager).expect(200)).body,
    );
    const school = page.items.find((item) => item.name === 'School Bag');
    expect(school).toMatchObject({
      code: 'P00001',
      variantCount: 2,
      minPrice: '1400.00',
      maxPrice: '1500.00',
    });
    const detail = productSchema.parse(
      (
        await http()
          .get(`/api/v1/catalog/products/${school?.id}`)
          .set('Cookie', manager)
          .expect(200)
      ).body,
    );
    expect(detail).toMatchObject({
      category: { name: 'School', parentName: 'Backpack' },
      brand: { name: 'Padma' },
    });
    expect(
      detail.variants.map((variant) => [variant.sku, variant.size?.name, variant.wholesalePrice]),
    ).toEqual([
      ['P00001-01', 'Large', '1200.00'],
      ['P00001-02', 'Medium', null],
    ]);
    // Their first prices are in the price history, as for products made by hand.
    expect(await context.prisma.priceHistory.count()).toBe(4);
    expect(await context.prisma.auditLog.count({ where: { action: 'product.import' } })).toBe(1);
  });

  it('uses the lists that exist, whatever the case', async () => {
    await http()
      .post('/api/v1/catalog/categories')
      .set('Cookie', manager)
      .send({ name: 'Backpack', parentId: null, isActive: true })
      .expect(200);

    const checked = importPreviewSchema.parse(
      (await preview(await workbook([{ ...bag, Category: 'BACKPACK' }])).expect(200)).body,
    );
    expect(checked.toCreate.categories).toEqual([]);

    await commit(await workbook([{ ...bag, Category: 'BACKPACK' }])).expect(200);
    const { categories } = categoryListSchema.parse(
      (await http().get('/api/v1/catalog/categories').set('Cookie', manager).expect(200)).body,
    );
    expect(categories).toHaveLength(1);
  });

  it('reports problems found against the database, and imports nothing', async () => {
    await commit(await workbook([{ ...bag, Barcode: 'ABC-1234' }])).expect(200);
    await http()
      .put(`/api/v1/catalog/categories/${(await context.prisma.category.findFirstOrThrow()).id}`)
      .set('Cookie', manager)
      .send({ name: 'Backpack', parentId: null, isActive: false })
      .expect(200);

    const file = await workbook([
      { ...bag, 'Product name': 'school bag' },
      { 'Product name': 'New Bag', Category: 'Backpack', 'Retail price': 100, Barcode: 'ABC-1234' },
    ]);
    const checked = importPreviewSchema.parse((await preview(file).expect(200)).body);

    expect(checked.issues.map((issue) => [issue.row, issue.column, issue.issue])).toEqual([
      [2, 'Product name', 'PRODUCT_EXISTS'],
      [2, 'Category', 'SWITCHED_OFF'],
      [3, 'Category', 'SWITCHED_OFF'],
      [3, 'Barcode', 'BARCODE_TAKEN'],
    ]);
    const refused = await commit(file);
    expect(refused.status).toBe(422);
    expect(reasonOf(refused.body)).toBe('IMPORT_HAS_ISSUES');
    expect(await context.prisma.product.count()).toBe(1);
  });

  it('refuses a file that is not a workbook, or misses columns', async () => {
    const csv = await preview(
      Buffer.from('Product name,Category,Retail price\nBag,Backpack,100\n'),
    );
    expect(csv.status).toBe(400);
    expect(reasonOf(csv.body)).toBe('IMPORT_NOT_XLSX');

    const missing = await preview(
      await workbook([{ 'Product name': 'Bag' }], ['Product name', 'Color']),
    );
    expect(missing.status).toBe(400);
    expect(reasonOf(missing.body)).toBe('IMPORT_MISSING_COLUMNS');

    const empty = await preview(await workbook([]));
    expect(reasonOf(empty.body)).toBe('IMPORT_EMPTY');

    const huge = await preview(Buffer.alloc(3 * 1024 * 1024, 1));
    expect(huge.status).toBe(413);
  });

  it('is closed to anyone without catalogue management everywhere', async () => {
    const store = await createLocation(context.prisma, 'S1');
    await createUser(context.prisma, {
      username: 'local',
      permissions: [PERMISSIONS.CATALOG_VIEW, PERMISSIONS.CATALOG_MANAGE],
      locationId: store.id,
    });
    const local = await signIn(context.app, 'local');

    await http().get('/api/v1/catalog/import/template').set('Cookie', local).expect(403);
    await preview(await workbook([bag]), local).expect(403);
    await commit(await workbook([bag]), local).expect(403);
    expect(await context.prisma.product.count()).toBe(0);
  });

  it('imports 5,000 variants and finds any of them in well under a second', async () => {
    const colors = ['Black', 'Blue', 'Brown', 'Red', 'Grey'];
    const lines: Line[] = [];
    for (let product = 1; product <= 1000; product += 1) {
      colors.forEach((color, index) => {
        lines.push({
          'Product name': `Bag Model ${product}`,
          Category: index === 0 ? `Range ${product % 20}` : undefined,
          Color: color,
          'Retail price': 1000 + product,
          Barcode: `BC${String(product * 10 + index).padStart(8, '0')}`,
        });
      });
    }
    const file = await workbook(lines);

    const started = performance.now();
    const done = importResultSchema.parse((await commit(file).expect(200)).body);
    const importMs = performance.now() - started;
    expect(done).toEqual({ products: 1000, variants: 5000 });
    expect(importMs).toBeLessThan(60_000);

    const timed = async (path: string, query: Record<string, string>) => {
      const start = performance.now();
      const response = await http().get(path).set('Cookie', manager).query(query).expect(200);
      return { ms: performance.now() - start, body: response.body as unknown };
    };
    const byName = await timed('/api/v1/catalog/products', { search: 'Model 777' });
    const bySku = await timed('/api/v1/catalog/variants/search', { q: 'P00777-03' });
    const byBarcode = await timed('/api/v1/catalog/variants/search', { q: 'BC00007772' });
    const byPart = await timed('/api/v1/catalog/variants/search', { q: 'model 77' });

    expect(productPageSchema.parse(byName.body).items.map((item) => item.name)).toEqual([
      'Bag Model 777',
    ]);
    expect(variantSearchResultSchema.parse(bySku.body).variants.map((hit) => hit.sku)).toEqual([
      'P00777-03',
    ]);
    expect(variantSearchResultSchema.parse(byBarcode.body).variants.map((hit) => hit.sku)).toEqual([
      'P00777-03',
    ]);
    expect(variantSearchResultSchema.parse(byPart.body).variants.length).toBeGreaterThan(0);
    for (const { ms } of [byName, bySku, byBarcode, byPart]) {
      expect(ms).toBeLessThan(1000);
    }
  }, 120_000);
});
