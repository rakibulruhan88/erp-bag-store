import { NestFactory } from '@nestjs/core';
import type { AttributeKind, AuthUser, Product } from '@bag-erp/shared';
import { AccessService } from '../modules/auth/access.service.js';
import { MasterDataService } from '../modules/catalog/master-data.service.js';
import { ProductsService } from '../modules/catalog/products.service.js';
import { AdjustmentsService } from '../modules/inventory/adjustments.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

/**
 * Adds ten sample products, with variants, for a demonstration or a test run:
 * six with opening stock at some places, four with none. Everything goes
 * through the same services the screens use (codes, SKUs, prices, opening
 * stock, audit), acting as the owner. A product whose name already exists is
 * left alone, so running it twice adds nothing.
 *
 *   Local:   pnpm --filter @bag-erp/api build, then node dist/scripts/demo-catalog.js
 *            from apps/api (tsx cannot run it: Nest needs decorator metadata)
 *   Server:  docker compose -f infra/production/docker-compose.yml exec \
 *              -e JOBS_ENABLED=false api node dist/scripts/demo-catalog.js
 *
 * It deletes nothing, but do not run it on a live business's database.
 */
process.env.JOBS_ENABLED = 'false';

type Option = { color: string | null; size: string | null; material: string | null };
type DemoVariant = Option & { retail: string; wholesale: string | null; cost: string };
type DemoProduct = {
  name: string;
  category: string;
  description: string;
  variants: DemoVariant[];
  /** Pieces of every variant at each place (location code); empty: no stock. */
  stock: Record<string, number>;
};

const v = (
  color: string | null,
  size: string | null,
  material: string | null,
  retail: string,
  wholesale: string | null,
  cost: string,
): DemoVariant => ({ color, size, material, retail, wholesale, cost });

const PRODUCTS: DemoProduct[] = [
  {
    name: 'Classic Laptop Backpack',
    category: 'Backpacks',
    description: 'Padded laptop pocket, water-resistant fabric.',
    variants: [
      v('Black', '15.6 inch', 'Nylon', '2200', '1850', '1300'),
      v('Navy Blue', '15.6 inch', 'Nylon', '2200', '1850', '1300'),
      v('Grey', '14 inch', 'Nylon', '2000', '1700', '1200'),
    ],
    stock: { WH: 20, S1: 5, S2: 3 },
  },
  {
    name: 'Kids School Backpack',
    category: 'Backpacks',
    description: 'Light backpack with two side pockets.',
    variants: [
      v('Maroon', 'Small', 'Canvas', '950', '800', '520'),
      v('Navy Blue', 'Small', 'Canvas', '950', '800', '520'),
      v('Black', 'Medium', 'Canvas', '1100', '920', '600'),
    ],
    stock: { S1: 6, S3: 4 },
  },
  {
    name: 'Leather Office Bag',
    category: 'Office Bags',
    description: 'Genuine leather, fits a 15.6 inch laptop.',
    variants: [
      v('Brown', '15.6 inch', 'Genuine Leather', '5500', '4800', '3600'),
      v('Black', '15.6 inch', 'Genuine Leather', '5500', '4800', '3600'),
      v('Tan', '14 inch', 'Genuine Leather', '5200', '4500', '3400'),
    ],
    stock: { WH: 6, S1: 2, S2: 2 },
  },
  {
    name: 'Executive Briefcase',
    category: 'Office Bags',
    description: 'Hard frame briefcase with number lock.',
    variants: [
      v('Black', 'Medium', 'PU Leather', '3200', '2700', '2000'),
      v('Brown', 'Medium', 'PU Leather', '3200', '2700', '2000'),
    ],
    stock: {},
  },
  {
    name: 'Ladies Tote Bag',
    category: 'Ladies Bags',
    description: 'Roomy tote with an inside zip pocket.',
    variants: [
      v('Tan', 'Large', 'PU Leather', '1800', '1500', '1050'),
      v('Black', 'Large', 'PU Leather', '1800', '1500', '1050'),
      v('Maroon', 'Large', 'PU Leather', '1800', '1500', '1050'),
    ],
    stock: { S2: 4, S3: 3 },
  },
  {
    name: 'Mini Crossbody Bag',
    category: 'Ladies Bags',
    description: 'Small bag with an adjustable strap.',
    variants: [
      v('Black', 'Small', 'PU Leather', '1200', '1000', '700'),
      v('Tan', 'Small', 'PU Leather', '1200', '1000', '700'),
      v('Grey', 'Small', 'PU Leather', '1200', '1000', '700'),
    ],
    stock: {},
  },
  {
    name: 'Travel Duffel Bag',
    category: 'Travel Bags',
    description: 'Weekend bag with a shoe compartment.',
    variants: [
      v('Black', 'Large', 'Nylon', '2800', '2400', '1700'),
      v('Grey', 'Large', 'Nylon', '2800', '2400', '1700'),
      v('Navy Blue', 'Medium', 'Canvas', '2500', '2100', '1500'),
    ],
    stock: { WH: 10, S3: 2 },
  },
  {
    name: 'Trolley Cabin Bag',
    category: 'Travel Bags',
    description: 'Four-wheel cabin size trolley.',
    variants: [
      v('Black', 'Medium', 'Nylon', '6500', '5800', '4200'),
      v('Navy Blue', 'Medium', 'Nylon', '6500', '5800', '4200'),
    ],
    stock: {},
  },
  {
    name: 'Men Leather Wallet',
    category: 'Wallets',
    description: 'Bi-fold wallet with eight card slots.',
    variants: [
      v('Black', null, 'Genuine Leather', '850', '700', '450'),
      v('Brown', null, 'Genuine Leather', '850', '700', '450'),
      v('Tan', null, 'Genuine Leather', '850', '700', '450'),
    ],
    stock: { S1: 15, S2: 10, S3: 10 },
  },
  {
    name: 'Ladies Long Wallet',
    category: 'Wallets',
    description: 'Zip-around wallet with a phone pocket.',
    variants: [
      v('Maroon', null, 'PU Leather', '650', '550', '350'),
      v('Black', null, 'PU Leather', '650', '550', '350'),
      v('Tan', null, 'PU Leather', '650', '550', '350'),
    ],
    stock: {},
  },
];

const { AppModule } = await import('../app.module.js');
const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });

try {
  const prisma = app.get(PrismaService);
  const masterData = app.get(MasterDataService);
  const products = app.get(ProductsService);
  const adjustments = app.get(AdjustmentsService);

  const owner = await prisma.user.findUnique({ where: { username: 'owner' } });
  const found = owner ? await app.get(AccessService).findActiveUser(owner.id, true) : null;
  if (!found) {
    throw new Error('No active user named "owner".');
  }
  const actor: AuthUser = found;

  const categories = new Map(
    (await masterData.listCategories()).map((row) => [row.name, row.id] as const),
  );
  async function categoryId(name: string): Promise<string> {
    const known = categories.get(name);
    if (known) {
      return known;
    }
    const made = await masterData.createCategory(actor, {
      name,
      parentId: null,
      isActive: true,
      description: null,
      imageId: null,
    });
    categories.set(name, made.id);
    return made.id;
  }

  const attributes = new Map(
    (await masterData.listAttributes()).map((row) => [`${row.kind}:${row.name}`, row.id] as const),
  );
  async function attributeId(kind: AttributeKind, name: string | null): Promise<string | null> {
    if (name === null) {
      return null;
    }
    const known = attributes.get(`${kind}:${name}`);
    if (known) {
      return known;
    }
    const made = await masterData.createAttribute(actor, { kind, name });
    attributes.set(`${kind}:${name}`, made.id);
    return made.id;
  }

  const locations = new Map(
    (await prisma.location.findMany({ select: { id: true, code: true } })).map(
      (row) => [row.code, row.id] as const,
    ),
  );
  const openingLines = new Map<
    string,
    { variantId: string; quantity: number; unitCost: string }[]
  >();

  let added = 0;
  for (const demo of PRODUCTS) {
    if (await prisma.product.findFirst({ where: { name: demo.name }, select: { id: true } })) {
      process.stdout.write(`Skipped (already there): ${demo.name}\n`);
      continue;
    }

    const variants = [];
    for (const item of demo.variants) {
      variants.push({
        colorId: await attributeId('COLOR', item.color),
        sizeId: await attributeId('SIZE', item.size),
        materialId: await attributeId('MATERIAL', item.material),
        barcode: null,
        retailPrice: item.retail,
        wholesalePrice: item.wholesale,
        cost: item.cost,
      });
    }
    const product: Product = await products.create(actor, {
      name: demo.name,
      description: demo.description,
      categoryId: await categoryId(demo.category),
      brandId: null,
      variants: variants.map(({ cost: _cost, ...variant }) => variant),
      mediaIds: [],
    });
    added += 1;

    for (const [code, quantity] of Object.entries(demo.stock)) {
      const lines = openingLines.get(code) ?? [];
      for (const wanted of variants) {
        const made = product.variants.find(
          (variant) =>
            (variant.color?.id ?? null) === wanted.colorId &&
            (variant.size?.id ?? null) === wanted.sizeId &&
            (variant.material?.id ?? null) === wanted.materialId,
        );
        if (made) {
          lines.push({ variantId: made.id, quantity, unitCost: wanted.cost });
        }
      }
      openingLines.set(code, lines);
    }
    process.stdout.write(`Added: ${demo.name} (${product.variants.length} variants)\n`);
  }

  for (const [code, lines] of openingLines) {
    const locationId = locations.get(code);
    if (!locationId || lines.length === 0) {
      continue;
    }
    const adjustment = await adjustments.opening(actor, {
      locationId,
      note: 'Sample stock for testing',
      lines,
    });
    process.stdout.write(`Opening stock ${adjustment.number} at ${code}: ${lines.length} items\n`);
  }

  process.stdout.write(`Done: ${added} products added.\n`);
} finally {
  await app.close();
}
