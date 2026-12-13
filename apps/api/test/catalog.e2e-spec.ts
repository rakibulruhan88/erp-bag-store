import {
  apiErrorSchema,
  attributeValueSchema,
  brandSchema,
  categoryListSchema,
  categorySchema,
  PERMISSIONS,
  priceHistorySchema,
  productPageSchema,
  productSchema,
  variantSchema,
  variantSearchResultSchema,
  type AttributeKind,
  type Product,
} from '@bag-erp/shared';
import request from 'supertest';
import { createLocation, signIn, signInWithMfa } from './support/actors.js';
import { createTestApp, createUser, resetDatabase, type TestApp } from './support/app.js';

describe('Catalogue', () => {
  let context: TestApp;
  const http = () => request(context.app.getHttpServer());
  const reasonOf = (body: unknown) => apiErrorSchema.parse(body).reason;

  /** Runs the whole catalogue: every catalogue permission, everywhere, with two-step sign-in. */
  let manager: string;
  let category: { id: string };

  const post = (path: string, body: object, cookie = manager) =>
    http().post(`/api/v1/catalog/${path}`).set('Cookie', cookie).send(body);
  const put = (path: string, body: object, cookie = manager) =>
    http().put(`/api/v1/catalog/${path}`).set('Cookie', cookie).send(body);
  const get = (path: string, cookie = manager) =>
    http().get(`/api/v1/catalog/${path}`).set('Cookie', cookie);

  async function attribute(kind: AttributeKind, name: string) {
    return attributeValueSchema.parse((await post('attributes', { kind, name }).expect(200)).body);
  }

  const variant = (overrides: object = {}) => ({
    colorId: null,
    sizeId: null,
    materialId: null,
    barcode: null,
    retailPrice: '1500',
    wholesalePrice: '1200',
    ...overrides,
  });

  const product = (overrides: object = {}) => ({
    name: 'Classic Laptop Backpack',
    description: null,
    categoryId: category.id,
    brandId: null,
    variants: [variant()],
    ...overrides,
  });

  async function createProduct(overrides: object = {}): Promise<Product> {
    return productSchema.parse((await post('products', product(overrides)).expect(200)).body);
  }

  /** Someone who can only look, at one store: a cashier. */
  async function cashier(): Promise<string> {
    const store = await createLocation(context.prisma, 'S1');
    await createUser(context.prisma, {
      username: 'cashier1',
      permissions: [PERMISSIONS.CATALOG_VIEW],
      locationId: store.id,
    });
    return signIn(context.app, 'cashier1');
  }

  beforeAll(async () => {
    context = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(context.prisma);
    await createUser(context.prisma, {
      username: 'manager',
      permissions: [PERMISSIONS.CATALOG_VIEW, PERMISSIONS.CATALOG_MANAGE, PERMISSIONS.PRICE_UPDATE],
    });
    manager = await signInWithMfa(context.app, 'manager');
    category = categorySchema.parse(
      (await post('categories', { name: 'Backpacks', parentId: null, isActive: true }).expect(200))
        .body,
    );
  });

  afterAll(async () => {
    await context.app.close();
  });

  describe('categories, brands and options', () => {
    it('keeps sub-categories one level deep', async () => {
      const child = categorySchema.parse(
        (
          await post('categories', {
            name: 'School',
            parentId: category.id,
            isActive: true,
          }).expect(200)
        ).body,
      );

      const grandchild = await post('categories', {
        name: 'Kids',
        parentId: child.id,
        isActive: true,
      });
      expect(grandchild.status).toBe(400);
      expect(reasonOf(grandchild.body)).toBe('CATEGORY_TOO_DEEP');

      // A category that has sub-categories cannot be tucked under another.
      const other = categorySchema.parse(
        (await post('categories', { name: 'Travel', parentId: null, isActive: true }).expect(200))
          .body,
      );
      const moved = await put(`categories/${category.id}`, {
        name: 'Backpacks',
        parentId: other.id,
        isActive: true,
      });
      expect(moved.status).toBe(400);
      expect(reasonOf(moved.body)).toBe('CATEGORY_TOO_DEEP');

      const self = await put(`categories/${other.id}`, {
        name: 'Travel',
        parentId: other.id,
        isActive: true,
      });
      expect(self.status).toBe(400);
    });

    it('refuses the same name twice under one parent, whatever the case', async () => {
      const again = await post('categories', { name: 'BACKPACKS', parentId: null, isActive: true });
      expect(again.status).toBe(409);
      expect(reasonOf(again.body)).toBe('NAME_TAKEN');

      // The same name under different parents is fine: "Large" under two categories.
      const other = categorySchema.parse(
        (await post('categories', { name: 'Travel', parentId: null, isActive: true }).expect(200))
          .body,
      );
      await post('categories', { name: 'Large', parentId: category.id, isActive: true }).expect(
        200,
      );
      await post('categories', { name: 'Large', parentId: other.id, isActive: true }).expect(200);
    });

    it('lists categories with how many products each holds', async () => {
      await createProduct();

      const response = await get('categories').expect(200);

      const { categories } = categoryListSchema.parse(response.body);
      expect(categories.find((item) => item.id === category.id)?.productCount).toBe(1);
    });

    it('gives a category a description and a picture', async () => {
      const picture = await context.prisma.mediaFile.create({
        data: {
          kind: 'IMAGE',
          mimeType: 'image/jpeg',
          name: 'cover.jpg',
          storageKey: `${'a'.repeat(32)}.jpg`,
          sizeBytes: 10,
        },
      });
      const video = await context.prisma.mediaFile.create({
        data: {
          kind: 'VIDEO',
          mimeType: 'video/mp4',
          name: 'clip.mp4',
          storageKey: `${'b'.repeat(32)}.mp4`,
          sizeBytes: 10,
        },
      });
      const body = {
        name: 'Backpacks',
        parentId: null,
        isActive: true,
        description: 'For school and office',
      };

      const saved = await put(`categories/${category.id}`, { ...body, imageId: picture.id }).expect(
        200,
      );
      expect(categorySchema.parse(saved.body)).toMatchObject({
        description: 'For school and office',
        image: { id: picture.id, name: 'cover.jpg' },
      });
      const read = await get(`categories/${category.id}`).expect(200);
      expect(categorySchema.parse(read.body).image?.id).toBe(picture.id);

      // Only a picture will do.
      const refused = await put(`categories/${category.id}`, { ...body, imageId: video.id });
      expect(refused.status).toBe(400);
      expect(reasonOf(refused.body)).toBe('MEDIA_NOT_FOUND');
      await get('categories/0193a8f0-0000-7000-8000-00000000dead').expect(404);
    });

    it('moves products into a category, out of the one they were in', async () => {
      const travel = categorySchema.parse(
        (await post('categories', { name: 'Travel', parentId: null, isActive: true }).expect(200))
          .body,
      );
      const school = categorySchema.parse(
        (
          await post('categories', { name: 'School', parentId: travel.id, isActive: true }).expect(
            200,
          )
        ).body,
      );
      const [one, two] = [
        await createProduct({ name: 'Bag One' }),
        await createProduct({ name: 'Bag Two' }),
      ];

      const moved = await put(`categories/${school.id}/products`, {
        productIds: [one.id, two.id],
      }).expect(200);

      expect(categorySchema.parse(moved.body).productCount).toBe(2);
      const { categories } = categoryListSchema.parse((await get('categories').expect(200)).body);
      // The parent counts what its sub-category holds; the old home is empty.
      expect(categories.find((item) => item.id === travel.id)?.productCount).toBe(2);
      expect(categories.find((item) => item.id === category.id)?.productCount).toBe(0);
      expect(await context.prisma.auditLog.count({ where: { action: 'category.products' } })).toBe(
        1,
      );

      const unknown = await put(`categories/${school.id}/products`, {
        productIds: [one.id, '0193a8f0-0000-7000-8000-00000000dead'],
      });
      expect(unknown.status).toBe(400);
      await put(
        `categories/${school.id}/products`,
        { productIds: [one.id] },
        await cashier(),
      ).expect(403);
    });

    it('adds, renames and switches off a brand', async () => {
      const brand = brandSchema.parse(
        (await post('brands', { name: 'Padma', isActive: true }).expect(200)).body,
      );
      expect(
        reasonOf((await post('brands', { name: 'padma', isActive: true }).expect(409)).body),
      ).toBe('NAME_TAKEN');

      const updated = await put(`brands/${brand.id}`, {
        name: 'Padma Bags',
        isActive: false,
      }).expect(200);
      expect(brandSchema.parse(updated.body)).toMatchObject({
        name: 'Padma Bags',
        isActive: false,
      });
    });

    it('keeps colours, sizes and materials apart', async () => {
      await attribute('COLOR', 'Brown');
      // "Brown" as a material (brown leather) does not clash with the colour.
      await attribute('MATERIAL', 'Brown');

      const again = await post('attributes', { kind: 'COLOR', name: 'brown' });
      expect(again.status).toBe(409);
    });

    it('lets a cashier look but not change', async () => {
      const cookie = await cashier();

      await get('categories', cookie).expect(200);
      await get('brands', cookie).expect(200);
      await get('attributes', cookie).expect(200);
      await post('brands', { name: 'Sneaky', isActive: true }, cookie).expect(403);
    });

    it('refuses someone who manages the catalogue at one store only', async () => {
      const store = await createLocation(context.prisma, 'S2');
      await createUser(context.prisma, {
        username: 'local',
        permissions: [PERMISSIONS.CATALOG_VIEW, PERMISSIONS.CATALOG_MANAGE],
        locationId: store.id,
      });

      await post(
        'brands',
        { name: 'Local', isActive: true },
        await signIn(context.app, 'local'),
      ).expect(403);
    });
  });

  describe('creating a product', () => {
    it('gives the product a code and each variant a SKU', async () => {
      const black = await attribute('COLOR', 'Black');
      const blue = await attribute('COLOR', 'Blue');

      const created = await createProduct({
        variants: [
          variant({ colorId: black.id }),
          variant({ colorId: blue.id, retailPrice: '1650.5', wholesalePrice: null }),
        ],
      });

      expect(created.code).toBe('P00001');
      expect(created.variants.map((item) => item.sku)).toEqual(['P00001-01', 'P00001-02']);
      expect(created.variants[0]).toMatchObject({
        retailPrice: '1500.00',
        wholesalePrice: '1200.00',
      });
      expect(created.variants[1]).toMatchObject({
        color: { name: 'Blue' },
        retailPrice: '1650.50',
        wholesalePrice: null,
      });
      expect((await createProduct({ name: 'Second Bag' })).code).toBe('P00002');
    });

    it('never gives two products the same code, even at the same moment', async () => {
      const created = await Promise.all(
        Array.from({ length: 6 }, (_, index) => createProduct({ name: `Bag ${index}` })),
      );

      expect(new Set(created.map((item) => item.code)).size).toBe(6);
    });

    it('starts the price history with the first prices', async () => {
      const created = await createProduct();

      const response = await get(`variants/${created.variants[0]?.id}/price-history`).expect(200);

      const { changes } = priceHistorySchema.parse(response.body);
      expect(
        changes
          .map((change) => [change.kind, change.oldPrice, change.newPrice])
          .sort(([a], [b]) => String(a).localeCompare(String(b))),
      ).toEqual([
        ['RETAIL', null, '1500.00'],
        ['WHOLESALE', null, '1200.00'],
      ]);
      expect(changes[0]?.changedBy?.fullName).toBe('Test manager');
    });

    it('refuses a category that is missing or switched off', async () => {
      const missing = await post(
        'products',
        product({ categoryId: '0193a8f0-0000-7000-8000-00000000dead' }),
      );
      expect(missing.status).toBe(400);
      expect(reasonOf(missing.body)).toBe('CATEGORY_NOT_FOUND');

      await put(`categories/${category.id}`, {
        name: 'Backpacks',
        parentId: null,
        isActive: false,
      }).expect(200);
      expect((await post('products', product())).status).toBe(400);
    });

    it('refuses a size offered as a colour', async () => {
      const large = await attribute('SIZE', 'Large');

      const response = await post(
        'products',
        product({ variants: [variant({ colorId: large.id })] }),
      );

      expect(response.status).toBe(400);
      expect(reasonOf(response.body)).toBe('ATTRIBUTE_NOT_FOUND');
    });

    it('refuses two variants that are the same', async () => {
      const black = await attribute('COLOR', 'Black');

      const response = await post(
        'products',
        product({ variants: [variant({ colorId: black.id }), variant({ colorId: black.id })] }),
      );

      expect(response.status).toBe(409);
      expect(reasonOf(response.body)).toBe('VARIANT_EXISTS');
    });

    it('refuses a barcode another item already has', async () => {
      await createProduct({ variants: [variant({ barcode: '8901234567890' })] });

      const response = await post(
        'products',
        product({ name: 'Other Bag', variants: [variant({ barcode: '8901234567890' })] }),
      );

      expect(response.status).toBe(409);
      expect(reasonOf(response.body)).toBe('BARCODE_TAKEN');
    });

    it('refuses a barcode shaped like one of our SKUs', async () => {
      const response = await post(
        'products',
        product({ variants: [variant({ barcode: 'p00042-01' })] }),
      );

      expect(response.status).toBe(400);
      expect(await context.prisma.product.count()).toBe(0);
    });

    it('refuses bad prices', async () => {
      await post('products', product({ variants: [variant({ retailPrice: '0' })] })).expect(400);
      await post(
        'products',
        product({ variants: [variant({ retailPrice: '1000', wholesalePrice: '1000.01' })] }),
      ).expect(400);
      await post('products', product({ variants: [variant({ retailPrice: '12.345' })] })).expect(
        400,
      );
      await post('products', product({ variants: [variant({ retailPrice: 1500 })] })).expect(400);
      expect(await context.prisma.product.count()).toBe(0);
    });

    it('is closed to a cashier', async () => {
      await post('products', product(), await cashier()).expect(403);
    });
  });

  describe('changing a product', () => {
    it('renames and switches off a product', async () => {
      const created = await createProduct();

      const response = await put(`products/${created.id}`, {
        name: 'Classic Backpack 2.0',
        description: 'Padded 15-inch sleeve',
        categoryId: category.id,
        brandId: null,
        isActive: false,
      }).expect(200);

      expect(productSchema.parse(response.body)).toMatchObject({
        name: 'Classic Backpack 2.0',
        description: 'Padded 15-inch sleeve',
        isActive: false,
        code: created.code,
      });
    });

    it('adds a variant with the next SKU', async () => {
      const black = await attribute('COLOR', 'Black');
      const created = await createProduct();

      const response = await post(
        `products/${created.id}/variants`,
        variant({ colorId: black.id }),
      ).expect(200);

      expect(productSchema.parse(response.body).variants.map((item) => item.sku)).toEqual([
        'P00001-01',
        'P00001-02',
      ]);

      const twin = await post(`products/${created.id}/variants`, variant({ colorId: black.id }));
      expect(twin.status).toBe(409);
      expect(reasonOf(twin.body)).toBe('VARIANT_EXISTS');
    });

    it('numbers variants added at the same moment differently', async () => {
      const colours = await Promise.all(
        ['Black', 'Blue', 'Red', 'Green'].map((name) => attribute('COLOR', name)),
      );
      const created = await createProduct();

      await Promise.all(
        colours.map((colour) =>
          post(`products/${created.id}/variants`, variant({ colorId: colour.id })).expect(200),
        ),
      );

      const { variants } = productSchema.parse(
        (await get(`products/${created.id}`).expect(200)).body,
      );
      expect(variants.map((item) => item.sku)).toEqual([
        'P00001-01',
        'P00001-02',
        'P00001-03',
        'P00001-04',
        'P00001-05',
      ]);
    });

    it('changes what a variant is, but not into a twin of another', async () => {
      const black = await attribute('COLOR', 'Black');
      const blue = await attribute('COLOR', 'Blue');
      const created = await createProduct({
        variants: [variant({ colorId: black.id }), variant({ colorId: blue.id })],
      });
      const [first, second] = created.variants;

      const updated = await put(`variants/${second?.id}`, {
        colorId: blue.id,
        sizeId: null,
        materialId: null,
        barcode: 'BLUE-0001',
        isActive: false,
      }).expect(200);
      expect(variantSchema.parse(updated.body)).toMatchObject({
        barcode: 'BLUE-0001',
        isActive: false,
      });
      // The SKU and the prices are not this route's to change.
      expect(variantSchema.parse(updated.body)).toMatchObject({
        sku: second?.sku,
        retailPrice: '1500.00',
      });

      const twin = await put(`variants/${second?.id}`, {
        colorId: black.id,
        sizeId: null,
        materialId: null,
        barcode: null,
        isActive: true,
      });
      expect(twin.status).toBe(409);
      expect(first?.color?.name).toBe('Black');
    });
  });

  describe('prices', () => {
    const prices = (overrides: object = {}) => ({
      retailPrice: '1800',
      wholesalePrice: '1200',
      reason: 'Supplier raised cost',
      ...overrides,
    });

    it('changes a price and remembers the old one, who and why', async () => {
      const created = await createProduct();
      const id = created.variants[0]?.id;

      const response = await put(`variants/${id}/prices`, prices()).expect(200);

      expect(variantSchema.parse(response.body)).toMatchObject({
        retailPrice: '1800.00',
        wholesalePrice: '1200.00',
      });
      const { changes } = priceHistorySchema.parse(
        (await get(`variants/${id}/price-history`).expect(200)).body,
      );
      // Only the retail price moved, so only it gets a new line.
      expect(changes).toHaveLength(3);
      expect(changes[0]).toMatchObject({
        kind: 'RETAIL',
        oldPrice: '1500.00',
        newPrice: '1800.00',
        reason: 'Supplier raised cost',
      });
      const entry = await context.prisma.auditLog.findFirstOrThrow({
        where: { action: 'price.update' },
      });
      expect(entry.before).toMatchObject({ retailPrice: '1500.00' });
      expect(entry.after).toMatchObject({ retailPrice: '1800.00' });
    });

    it('records nothing when the prices are sent unchanged', async () => {
      const created = await createProduct();
      const id = created.variants[0]?.id;

      await put(`variants/${id}/prices`, prices({ retailPrice: '1500.00' })).expect(200);

      expect(await context.prisma.priceHistory.count()).toBe(2);
      expect(await context.prisma.auditLog.count({ where: { action: 'price.update' } })).toBe(0);
    });

    it('records taking the wholesale price away', async () => {
      const created = await createProduct();
      const id = created.variants[0]?.id;

      await put(
        `variants/${id}/prices`,
        prices({ retailPrice: '1500', wholesalePrice: null }),
      ).expect(200);

      const { changes } = priceHistorySchema.parse(
        (await get(`variants/${id}/price-history`).expect(200)).body,
      );
      expect(changes[0]).toMatchObject({ kind: 'WHOLESALE', oldPrice: '1200.00', newPrice: null });
    });

    it('needs its own permission, held everywhere', async () => {
      const created = await createProduct();
      await createUser(context.prisma, {
        username: 'editor',
        permissions: [PERMISSIONS.CATALOG_VIEW, PERMISSIONS.CATALOG_MANAGE],
      });
      const editor = await signInWithMfa(context.app, 'editor');

      await put(`variants/${created.variants[0]?.id}/prices`, prices(), editor).expect(403);
    });

    it('is open to a user who skipped two-step sign-in', async () => {
      const created = await createProduct();
      await createUser(context.prisma, {
        username: 'pricer',
        permissions: [PERMISSIONS.PRICE_UPDATE],
      });

      const response = await put(
        `variants/${created.variants[0]?.id}/prices`,
        prices(),
        await signIn(context.app, 'pricer'),
      );

      expect(response.status).toBe(200);
      expect(await context.prisma.priceHistory.count()).toBeGreaterThan(2);
    });

    it('refuses a wholesale price above the retail price', async () => {
      const created = await createProduct();

      await put(
        `variants/${created.variants[0]?.id}/prices`,
        prices({ retailPrice: '1000', wholesalePrice: '1100' }),
      ).expect(400);
    });

    it('keeps the price history from being edited, and prices from going to zero', async () => {
      const created = await createProduct();

      await expect(
        context.prisma.priceHistory.updateMany({ data: { reason: 'tampered' } }),
      ).rejects.toThrow(/append-only/);
      await expect(context.prisma.priceHistory.deleteMany()).rejects.toThrow(/append-only/);
      // Even code that bypasses the API cannot store a zero selling price.
      await expect(
        context.prisma.productVariant.update({
          where: { id: created.variants[0]?.id },
          data: { retailPrice: 0 },
        }),
      ).rejects.toThrow();
    });
  });

  describe('saving the whole page', () => {
    const existing = (item: Product['variants'][number], overrides: object = {}) => ({
      id: item.id,
      colorId: item.color?.id ?? null,
      sizeId: item.size?.id ?? null,
      materialId: item.material?.id ?? null,
      barcode: item.barcode,
      isActive: item.isActive,
      ...overrides,
    });
    const page = (created: Product, overrides: object = {}) => ({
      name: created.name,
      description: created.description,
      categoryId: category.id,
      brandId: null,
      isActive: true,
      mediaIds: [],
      variants: created.variants.map((item) => existing(item)),
      newVariants: [],
      ...overrides,
    });
    const save = (id: string, body: object, cookie = manager) =>
      put(`products/${id}/page`, body, cookie);

    it('saves details, changed variants and new variants together', async () => {
      const black = await attribute('COLOR', 'Black');
      const blue = await attribute('COLOR', 'Blue');
      const created = await createProduct({ variants: [variant({ colorId: black.id })] });
      const [first] = created.variants;

      const response = await save(
        created.id,
        page(created, {
          name: 'Classic Backpack 2.0',
          isActive: false,
          variants: [
            existing(first as Product['variants'][number], {
              barcode: 'BLK-0001',
              isActive: false,
            }),
          ],
          newVariants: [variant({ colorId: blue.id, retailPrice: '1700', wholesalePrice: null })],
        }),
      ).expect(200);

      const saved = productSchema.parse(response.body);
      expect(saved).toMatchObject({
        name: 'Classic Backpack 2.0',
        isActive: false,
        code: created.code,
      });
      expect(saved.variants).toHaveLength(2);
      expect(saved.variants[0]).toMatchObject({
        sku: 'P00001-01',
        barcode: 'BLK-0001',
        isActive: false,
      });
      expect(saved.variants[1]).toMatchObject({
        sku: 'P00001-02',
        color: { name: 'Blue' },
        retailPrice: '1700.00',
        wholesalePrice: null,
      });
      expect(await context.prisma.auditLog.count({ where: { action: 'product.save' } })).toBe(1);
    });

    it('never changes the price of a variant that already exists', async () => {
      const created = await createProduct();

      await save(created.id, page(created, { name: 'Renamed Bag' })).expect(200);

      const { variants } = productSchema.parse(
        (await get(`products/${created.id}`).expect(200)).body,
      );
      expect(variants[0]).toMatchObject({ retailPrice: '1500.00', wholesalePrice: '1200.00' });
      expect(await context.prisma.priceHistory.count()).toBe(2);
    });

    it('saves nothing when any part is wrong', async () => {
      const black = await attribute('COLOR', 'Black');
      const created = await createProduct({ variants: [variant({ colorId: black.id })] });

      // The new variant repeats the one that exists.
      const response = await save(
        created.id,
        page(created, { name: 'Should Not Stick', newVariants: [variant({ colorId: black.id })] }),
      );

      expect(response.status).toBe(409);
      expect(reasonOf(response.body)).toBe('VARIANT_EXISTS');
      const after = productSchema.parse((await get(`products/${created.id}`).expect(200)).body);
      expect(after.name).toBe(created.name);
      expect(after.variants).toHaveLength(1);
    });

    it('counts a variant left off the page when judging duplicates', async () => {
      const black = await attribute('COLOR', 'Black');
      const blue = await attribute('COLOR', 'Blue');
      const created = await createProduct({
        variants: [variant({ colorId: black.id }), variant({ colorId: blue.id })],
      });
      const [first] = created.variants;

      const response = await save(
        created.id,
        page(created, {
          variants: [existing(first as Product['variants'][number])],
          newVariants: [variant({ colorId: blue.id })],
        }),
      );

      expect(response.status).toBe(409);
      // Leaving a variant off the page does not delete it.
      expect(await context.prisma.productVariant.count()).toBe(2);
    });

    it('lets two variants swap barcodes, but not take one from another product', async () => {
      const black = await attribute('COLOR', 'Black');
      const blue = await attribute('COLOR', 'Blue');
      const created = await createProduct({
        variants: [
          variant({ colorId: black.id, barcode: 'AAAA-1' }),
          variant({ colorId: blue.id, barcode: 'BBBB-2' }),
        ],
      });
      const [first, second] = created.variants as [
        Product['variants'][number],
        Product['variants'][number],
      ];

      const swapped = await save(
        created.id,
        page(created, {
          variants: [
            existing(first, { barcode: 'BBBB-2' }),
            existing(second, { barcode: 'AAAA-1' }),
          ],
        }),
      ).expect(200);
      expect(productSchema.parse(swapped.body).variants.map((item) => item.barcode)).toEqual([
        'BBBB-2',
        'AAAA-1',
      ]);

      await createProduct({ name: 'Other Bag', variants: [variant({ barcode: 'OTHER-9' })] });
      const stolen = await save(
        created.id,
        page(created, { variants: [existing(first, { barcode: 'OTHER-9' }), existing(second)] }),
      );
      expect(stolen.status).toBe(409);
      expect(reasonOf(stolen.body)).toBe('BARCODE_TAKEN');
    });

    it('refuses a variant that belongs to another product', async () => {
      const created = await createProduct();
      const other = await createProduct({ name: 'Other Bag' });

      const response = await save(
        created.id,
        page(created, { variants: [existing(other.variants[0] as Product['variants'][number])] }),
      );

      expect(response.status).toBe(404);
      expect(reasonOf(response.body)).toBe('VARIANT_NOT_FOUND');
    });

    it('is closed to a cashier', async () => {
      const created = await createProduct();

      await save(created.id, page(created), await cashier()).expect(403);
    });
  });

  describe('changing several prices together', () => {
    const body = (created: Product, retail: string[], reason: string | null = 'Eid offer') => ({
      reason,
      prices: created.variants.map((item, index) => ({
        variantId: item.id,
        retailPrice: retail[index] ?? item.retailPrice,
        wholesalePrice: null,
      })),
    });

    async function twoVariants(): Promise<Product> {
      const black = await attribute('COLOR', 'Black');
      const blue = await attribute('COLOR', 'Blue');
      return createProduct({
        variants: [
          variant({ colorId: black.id, wholesalePrice: null }),
          variant({ colorId: blue.id, wholesalePrice: null }),
        ],
      });
    }

    it('changes each price and records each in the history', async () => {
      const created = await twoVariants();

      const response = await put(
        `products/${created.id}/prices`,
        body(created, ['1600', '1500']),
      ).expect(200);

      expect(productSchema.parse(response.body).variants.map((item) => item.retailPrice)).toEqual([
        '1600.00',
        '1500.00',
      ]);
      // Two first prices, and one change: the second variant's price did not move.
      expect(await context.prisma.priceHistory.count()).toBe(3);
      const change = await context.prisma.priceHistory.findFirstOrThrow({
        where: { oldPrice: { not: null } },
      });
      expect(change.reason).toBe('Eid offer');
    });

    it('changes none when one is wrong', async () => {
      const created = await twoVariants();
      const other = await createProduct({ name: 'Other Bag' });
      const mixed = body(created, ['1600', '1700']);
      (mixed.prices[1] as { variantId: string }).variantId = other.variants[0]?.id ?? '';

      const response = await put(`products/${created.id}/prices`, mixed);

      expect(response.status).toBe(404);
      // Only the first prices of the three variants: no change was recorded.
      expect(await context.prisma.priceHistory.count({ where: { oldPrice: { not: null } } })).toBe(
        0,
      );
      const after = productSchema.parse((await get(`products/${created.id}`).expect(200)).body);
      expect(after.variants.map((item) => item.retailPrice)).toEqual(['1500.00', '1500.00']);
    });

    it('needs the price permission; two-step sign-in may be skipped', async () => {
      const created = await twoVariants();
      await createUser(context.prisma, {
        username: 'editor',
        permissions: [PERMISSIONS.CATALOG_VIEW, PERMISSIONS.CATALOG_MANAGE],
      });
      await createUser(context.prisma, {
        username: 'pricer',
        permissions: [PERMISSIONS.PRICE_UPDATE],
      });

      await put(
        `products/${created.id}/prices`,
        body(created, ['1600']),
        await signInWithMfa(context.app, 'editor'),
      ).expect(403);
      const oneStep = await put(
        `products/${created.id}/prices`,
        body(created, ['1600']),
        await signIn(context.app, 'pricer'),
      );
      expect(oneStep.status).toBe(200);
    });
  });

  describe('finding products', () => {
    const names = async (query: object, cookie = manager) =>
      productPageSchema
        .parse((await get('products', cookie).query(query).expect(200)).body)
        .items.map((item) => item.name);

    it('searches by name in any case and any language, by code, SKU and barcode', async () => {
      await createProduct({ variants: [variant({ barcode: '8901234567890' })] });
      await createProduct({ name: 'লেদার ট্রাভেল ব্যাগ' });

      expect(await names({ search: 'laptop BACK' })).toEqual(['Classic Laptop Backpack']);
      expect(await names({ search: 'ট্রাভেল' })).toEqual(['লেদার ট্রাভেল ব্যাগ']);
      expect(await names({ search: 'p00002' })).toEqual(['লেদার ট্রাভেল ব্যাগ']);
      expect(await names({ search: 'P00001-01' })).toEqual(['Classic Laptop Backpack']);
      expect(await names({ search: '8901234567890' })).toEqual(['Classic Laptop Backpack']);
      expect(await names({ search: 'nothing like this' })).toEqual([]);
    });

    it('shows a category together with its sub-categories', async () => {
      const school = categorySchema.parse(
        (
          await post('categories', {
            name: 'School',
            parentId: category.id,
            isActive: true,
          }).expect(200)
        ).body,
      );
      const travel = categorySchema.parse(
        (await post('categories', { name: 'Travel', parentId: null, isActive: true }).expect(200))
          .body,
      );
      await createProduct({ name: 'In parent' });
      await createProduct({ name: 'In child', categoryId: school.id });
      await createProduct({ name: 'Elsewhere', categoryId: travel.id });

      expect(await names({ categoryId: category.id })).toEqual(['In child', 'In parent']);
      expect(await names({ categoryId: school.id })).toEqual(['In child']);
    });

    it('hides switched-off products unless asked', async () => {
      const created = await createProduct();
      await put(`products/${created.id}`, {
        name: created.name,
        description: null,
        categoryId: category.id,
        brandId: null,
        isActive: false,
      }).expect(200);

      expect(await names({})).toEqual([]);
      expect(await names({ status: 'inactive' })).toEqual([created.name]);
      expect(await names({ status: 'all' })).toEqual([created.name]);
    });

    it('summarises each product: how many variants and the price range', async () => {
      const black = await attribute('COLOR', 'Black');
      const blue = await attribute('COLOR', 'Blue');
      await createProduct({
        variants: [
          variant({ colorId: black.id, retailPrice: '1500' }),
          variant({ colorId: blue.id, retailPrice: '950.75', wholesalePrice: null }),
          variant({ retailPrice: '12000', wholesalePrice: null }),
        ],
      });

      const page = productPageSchema.parse((await get('products').expect(200)).body);

      expect(page.items[0]).toMatchObject({
        variantCount: 3,
        minPrice: '950.75',
        maxPrice: '12000.00',
      });
      expect(page.meta.totalItems).toBe(1);
    });

    it('is open to a cashier', async () => {
      await createProduct();

      expect(await names({}, await cashier())).toEqual(['Classic Laptop Backpack']);
    });
  });

  describe('search at the counter', () => {
    const search = async (q: string, limit?: number) =>
      variantSearchResultSchema.parse(
        (
          await get('variants/search')
            .query({ q, ...(limit ? { limit } : {}) })
            .expect(200)
        ).body,
      ).variants;

    it('answers a scanned barcode with exactly that item', async () => {
      const black = await attribute('COLOR', 'Black');
      await createProduct({
        variants: [variant({ colorId: black.id, barcode: '8901234567890' }), variant()],
      });

      const hits = await search('8901234567890');

      expect(hits).toHaveLength(1);
      expect(hits[0]).toMatchObject({
        sku: 'P00001-01',
        color: { name: 'Black' },
        retailPrice: '1500.00',
        product: { code: 'P00001', name: 'Classic Laptop Backpack' },
      });
    });

    it('answers a whole SKU exactly, however it is typed', async () => {
      const black = await attribute('COLOR', 'Black');
      await createProduct({ variants: [variant(), variant({ colorId: black.id })] });

      expect((await search('p00001-02')).map((hit) => hit.sku)).toEqual(['P00001-02']);
    });

    it('finds by part of a name', async () => {
      const black = await attribute('COLOR', 'Black');
      await createProduct({ variants: [variant(), variant({ colorId: black.id })] });
      await createProduct({ name: 'Leather Wallet' });

      expect((await search('laptop')).map((hit) => hit.sku)).toEqual(['P00001-01', 'P00001-02']);
      expect((await search('laptop', 1)).map((hit) => hit.sku)).toEqual(['P00001-01']);
    });

    it('leaves out what cannot be sold', async () => {
      const black = await attribute('COLOR', 'Black');
      const live = await createProduct({ variants: [variant(), variant({ colorId: black.id })] });
      await put(`variants/${live.variants[1]?.id}`, {
        colorId: black.id,
        sizeId: null,
        materialId: null,
        barcode: null,
        isActive: false,
      }).expect(200);
      const gone = await createProduct({ name: 'Laptop Sleeve' });
      await put(`products/${gone.id}`, {
        name: gone.name,
        description: null,
        categoryId: category.id,
        brandId: null,
        isActive: false,
      }).expect(200);

      expect((await search('laptop')).map((hit) => hit.sku)).toEqual(['P00001-01']);
      expect(await search('P00001-02')).toEqual([]);
    });

    it('needs something to search for', async () => {
      await get('variants/search').query({ q: '  ' }).expect(400);
    });
  });
});
