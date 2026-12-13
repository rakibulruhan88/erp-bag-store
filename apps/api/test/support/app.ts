import { Controller, Get, type Type } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { PERMISSIONS, type Permission } from '@bag-erp/shared';
import type { Response } from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { AuthenticatedOnly, RequirePermissions } from '../../src/modules/auth/access.decorators.js';
import { hashPassword } from '../../src/modules/auth/password-hashing.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';

/** Routes that exist only in tests, one per access rule. */
@Controller('probe')
export class ProbeController {
  @RequirePermissions(PERMISSIONS.USER_MANAGE)
  @Get('manage-users')
  manageUsers() {
    return { ok: true };
  }

  @AuthenticatedOnly()
  @Get('signed-in')
  signedIn() {
    return { ok: true };
  }

  // Deliberately declares no access rule.
  @Get('undeclared')
  undeclared() {
    return { ok: true };
  }
}

export interface TestApp {
  app: NestExpressApplication;
  prisma: PrismaService;
}

export async function createTestApp(controllers: Type[] = [ProbeController]): Promise<TestApp> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule], controllers }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
  configureApp(app);
  await app.init();
  return { app, prisma: app.get(PrismaService) };
}

/** Empties every table the tests write. TRUNCATE is not caught by the audit trigger. */
export async function resetDatabase(prisma: PrismaService): Promise<void> {
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE sms_messages, sms_templates, sms_gateways, customer_payment_voids, customer_ledger_entries, sale_return_lines, customer_payments, sale_payments, sale_returns, sale_lines, sales, customers, register_cash_movements, register_sessions, stock_transfer_lines, stock_transfers, production_receipt_lines, production_receipts, purchase_return_lines, purchase_returns, supplier_ledger_entries, supplier_payments, goods_receipt_lines, goods_receipts, purchase_order_lines, purchase_orders, suppliers, data_transfers, reconciliation_runs, stock_count_items, stock_counts, stock_adjustment_items, stock_adjustments, stock_movements, stock_levels, product_media, media_files, price_history, price_tiers, product_variants, products, attribute_values, brands, categories, counters, audit_logs, auth_sessions, mfa_authenticators, mfa_recovery_codes, mfa_failures, user_roles, role_permissions, roles, users, locations, settings RESTART IDENTITY CASCADE',
  );
}

export const TEST_PASSWORD = 'correct-horse-battery-41';

interface UserOptions {
  username: string;
  permissions?: Permission[];
  roleKey?: string;
  locationId?: string | null;
  isActive?: boolean;
  mustChangePassword?: boolean;
  /** The user's role demands two-factor sign-in. */
  requiresMfa?: boolean;
}

/** A user with one role holding the given permissions. Password: TEST_PASSWORD. */
export async function createUser(prisma: PrismaService, options: UserOptions) {
  const roleKey = options.roleKey ?? `role_${options.username}`;
  const role = await prisma.role.upsert({
    where: { key: roleKey },
    update: {},
    create: {
      key: roleKey,
      name: roleKey,
      requiresMfa: options.requiresMfa ?? false,
      permissions: { create: (options.permissions ?? []).map((permission) => ({ permission })) },
    },
  });
  return prisma.user.create({
    data: {
      username: options.username,
      fullName: `Test ${options.username}`,
      passwordHash: await hashPassword(TEST_PASSWORD),
      isActive: options.isActive ?? true,
      mustChangePassword: options.mustChangePassword ?? false,
      roles: { create: { roleId: role.id, locationId: options.locationId ?? null } },
    },
  });
}

/**
 * The `name=value` of the session cookie a response set. Sent back by hand:
 * the cookie is `Secure`, and a test client on plain HTTP would not return it.
 */
export function sessionCookieOf(response: Response): string {
  const header = response.headers['set-cookie'] as unknown as string[] | undefined;
  const cookie = header?.find((value) => value.includes('sid='));
  if (!cookie) {
    throw new Error('The response set no session cookie');
  }
  return cookie.split(';')[0] ?? '';
}
