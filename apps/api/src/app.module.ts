import { Module } from '@nestjs/common';
import { AuthenticationModule } from '@nestjs/authentication';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { minutes, normalizeIp, ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { ApiExceptionFilter } from './common/errors/api-exception.filter.js';
import { SESSION_COOKIE } from '@bag-erp/shared';
import { envSchema, type Env } from './config/env.js';
import { AuditModule } from './modules/audit/audit.module.js';
import { accountOf } from './modules/auth/account-tracker.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { CatalogModule } from './modules/catalog/catalog.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { InventoryModule } from './modules/inventory/inventory.module.js';
import { JobsModule } from './modules/jobs/jobs.module.js';
import { LocationsModule } from './modules/locations/locations.module.js';
import { MediaModule } from './modules/media/media.module.js';
import { OpeningBalancesModule } from './modules/opening-balances/opening-balances.module.js';
import { PurchasingModule } from './modules/purchasing/purchasing.module.js';
import { CustomersModule } from './modules/customers/customers.module.js';
import { SmsModule } from './modules/sms/sms.module.js';
import { ReportsModule } from './modules/reports/reports.module.js';
import { PromotionsModule } from './modules/promotions/promotions.module.js';
import { SalesModule } from './modules/sales/sales.module.js';
import { StockTransfersModule } from './modules/stock-transfers/stock-transfers.module.js';
import { RolesModule } from './modules/roles/roles.module.js';
import { SettingsModule } from './modules/settings/settings.module.js';
import { TransfersModule } from './modules/transfers/transfers.module.js';
import { UsersModule } from './modules/users/users.module.js';
import { PrismaModule } from './prisma/prisma.module.js';

// Automated tests sign in hundreds of times from one address.
const isTestRun = () => process.env.NODE_ENV === 'test';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validationSchema: envSchema }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        skipIf: isTestRun,
        throttlers: [
          // Per IP address, on every route.
          {
            name: 'default',
            ttl: minutes(1),
            limit: config.get('RATE_LIMIT_PER_MINUTE', { infer: true }),
          },
          // Per username and IP address, wherever the request body names an account.
          {
            name: 'account',
            ttl: minutes(15),
            limit: 20,
            // A throttler's own skipIf replaces the module's, so both are checked.
            skipIf: (context) => isTestRun() || !accountOf(context.switchToHttp().getRequest()),
            getTracker: (request) => `${accountOf(request)}|${normalizeIp(request.ip)}`,
          },
        ],
      }),
    }),
    PrismaModule,
    AuditModule,
    AuthenticationModule.forRootAsync({
      // AuthModule's PermissionsGuard runs authentication itself, then checks access.
      globalGuard: false,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        session: {
          cookieName: SESSION_COOKIE,
          idleTtl: config.get('SESSION_IDLE_TTL', { infer: true }),
          absoluteTtl: config.get('SESSION_ABSOLUTE_TTL', { infer: true }),
          trustedOrigins: [config.get('WEB_ORIGIN', { infer: true })],
          // Shown under "where you are signed in" and kept for the audit trail.
          metadata: (request) => ({
            userAgent: request.headers['user-agent']?.slice(0, 300),
            ip: request.ip,
          }),
        },
        mfa: {
          issuer: config.get('APP_NAME', { infer: true }),
          encryption: { keys: [config.get('MFA_ENCRYPTION_KEY', { infer: true })] },
        },
        // The web app uses cookie sessions only. Token sign-in arrives with the mobile app.
        refreshToken: false,
      }),
    }),
    AuthModule,
    CatalogModule,
    HealthModule,
    InventoryModule,
    JobsModule,
    LocationsModule,
    MediaModule,
    PurchasingModule,
    CustomersModule,
    SmsModule,
    StockTransfersModule,
    SalesModule,
    PromotionsModule,
    OpeningBalancesModule,
    ReportsModule,
    RolesModule,
    SettingsModule,
    TransfersModule,
    UsersModule,
  ],
  providers: [
    { provide: APP_FILTER, useClass: ApiExceptionFilter },
    // In the root module, so it runs before authentication: guessed
    // credentials count against the limit instead of only being refused.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AppModule {}
