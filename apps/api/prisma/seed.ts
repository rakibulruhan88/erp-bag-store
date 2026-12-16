import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { OWNER_ROLE_KEY, passwordProblems, SYSTEM_ROLES } from '@bag-erp/shared';
import { LocationType, PrismaClient } from '../src/generated/prisma/client.js';
import { hashPassword } from '../src/modules/auth/password-hashing.js';

/**
 * Seeds what the application cannot run without: locations, the system roles
 * and the first owner account. Safe to run more than once: it never changes a
 * password or a name that already exists.
 *
 * With SEED_DEMO_USERS=true (never in production) it also adds one user per
 * role, for trying the system out.
 */
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const isProduction = process.env.NODE_ENV === 'production';

const LOCATIONS = [
  { code: 'HQ', name: 'Head Office', type: LocationType.HEAD_OFFICE },
  { code: 'WH', name: 'Warehouse', type: LocationType.WAREHOUSE },
  { code: 'FAC', name: 'Factory', type: LocationType.FACTORY },
  { code: 'S1', name: 'Store 1', type: LocationType.STORE },
  { code: 'S2', name: 'Store 2', type: LocationType.STORE },
  { code: 'S3', name: 'Store 3', type: LocationType.STORE },
];

// username, full name, role, location code (null = everywhere)
const DEMO_USERS: Array<[string, string, string, string | null]> = [
  ['ho.manager', 'Demo Head Office Manager', 'ho_manager', null],
  ['manager.s1', 'Demo Store Manager', 'store_manager', 'S1'],
  ['cashier.s1', 'Demo Cashier', 'cashier', 'S1'],
  ['cashier.s2', 'Demo Cashier, Store 2', 'cashier', 'S2'],
  ['warehouse', 'Demo Warehouse Keeper', 'warehouse_keeper', 'WH'],
  ['production', 'Demo Production Manager', 'production_manager', 'FAC'],
  ['accountant', 'Demo Accountant', 'accountant', null],
];

function requirePassword(name: string, username: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is not set. Add it to apps/api/.env before seeding.`);
  }
  const problems = passwordProblems(value, username);
  if (problems.length > 0) {
    throw new Error(`${name} is not an acceptable password: ${problems.join(', ')}`);
  }
  return value;
}

/**
 * The starting places, on a new installation only. After that the owner adds,
 * renames, closes and deletes places from Settings, and the seed (which runs
 * on every deploy) must not bring a deleted one back.
 */
async function seedLocations(): Promise<Map<string, string>> {
  if ((await prisma.location.count()) === 0) {
    await prisma.location.createMany({ data: LOCATIONS });
  }
  const rows = await prisma.location.findMany({ select: { id: true, code: true } });
  return new Map(rows.map((row) => [row.code, row.id]));
}

async function seedRoles(): Promise<Map<string, string>> {
  const ids = new Map<string, string>();
  for (const role of SYSTEM_ROLES) {
    const row = await prisma.role.upsert({
      where: { key: role.key },
      create: {
        key: role.key,
        name: role.name,
        isSystem: true,
        requiresMfa: role.requiresMfa,
        // Only a new installation gets these; the owner may have changed them since.
        maxDiscountPercent: role.discountLimit?.percent ?? null,
        maxDiscountAmount: role.discountLimit?.amount ?? null,
      },
      update: { isSystem: true, requiresMfa: role.requiresMfa },
    });
    ids.set(role.key, row.id);

    // System roles follow the code: permissions are replaced, not merged.
    await prisma.$transaction([
      prisma.rolePermission.deleteMany({ where: { roleId: row.id } }),
      prisma.rolePermission.createMany({
        data: role.permissions.map((permission) => ({ roleId: row.id, permission })),
      }),
    ]);
  }
  return ids;
}

async function ensureUser(
  username: string,
  fullName: string,
  password: string,
  roleId: string,
  locationId: string | null,
  mustChangePassword: boolean,
): Promise<boolean> {
  if (await prisma.user.findUnique({ where: { username } })) {
    return false;
  }
  await prisma.user.create({
    data: {
      username,
      fullName,
      passwordHash: await hashPassword(password),
      mustChangePassword,
      roles: { create: { roleId, locationId } },
    },
  });
  return true;
}

try {
  await prisma.setting.upsert({
    where: { key: 'company.currency' },
    create: { key: 'company.currency', value: 'BDT' },
    update: {},
  });

  const locationIds = await seedLocations();
  const roleIds = await seedRoles();

  const ownerRoleId = roleIds.get(OWNER_ROLE_KEY);
  if (!ownerRoleId) {
    throw new Error('The owner role is missing from SYSTEM_ROLES');
  }
  const ownerCreated = await ensureUser(
    'owner',
    'Owner',
    requirePassword('SEED_OWNER_PASSWORD', 'owner'),
    ownerRoleId,
    null,
    // A real installation must replace the password it was set up with.
    isProduction,
  );
  process.stdout.write(ownerCreated ? 'Created user "owner".\n' : 'User "owner" already exists.\n');

  if (process.env.SEED_DEMO_USERS === 'true') {
    if (isProduction) {
      throw new Error('SEED_DEMO_USERS must not be set in production');
    }
    for (const [username, fullName, roleKey, locationCode] of DEMO_USERS) {
      const roleId = roleIds.get(roleKey);
      const locationId = locationCode ? locationIds.get(locationCode) : null;
      if (!roleId) {
        throw new Error(`Demo user ${username} names an unknown role`);
      }
      if (locationId === undefined) {
        // The owner deleted that place; the demo user is simply left out.
        process.stdout.write(`Demo user ${username} skipped: no place ${locationCode}\n`);
        continue;
      }
      const created = await ensureUser(
        username,
        fullName,
        requirePassword('SEED_DEMO_PASSWORD', username),
        roleId,
        locationId,
        false,
      );
      if (created) {
        process.stdout.write(`Created demo user "${username}".\n`);
      }
    }
  }

  process.stdout.write('Seed complete.\n');
} finally {
  await prisma.$disconnect();
}
