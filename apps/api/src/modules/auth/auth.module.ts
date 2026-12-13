import { Module } from '@nestjs/common';
import { AuthenticationGuard } from '@nestjs/authentication';
import { APP_GUARD } from '@nestjs/core';
import './auth.types.js';
import { AccessService } from './access.service.js';
import { AuthAuditListener } from './auth-audit.listener.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { MfaController } from './mfa.controller.js';
import { PasswordService } from './password.service.js';
import { PermissionsGuard } from './permissions.guard.js';
import { PrismaAuthStore } from './prisma-auth.store.js';
import { SessionAuth } from './session-auth.provider.js';
import { SessionsController } from './sessions.controller.js';

/**
 * Sign-in, sessions and access rules. AuthenticationModule is told not to
 * register its own global guard (`globalGuard: false` in AppModule):
 * PermissionsGuard is the only one, and it runs authentication first.
 */
@Module({
  controllers: [AuthController, MfaController, SessionsController],
  providers: [
    AccessService,
    AuthAuditListener,
    AuthService,
    PasswordService,
    PrismaAuthStore,
    SessionAuth,
    // Not a global guard on its own: PermissionsGuard runs it, then checks access.
    AuthenticationGuard,
    { provide: APP_GUARD, useClass: PermissionsGuard },
  ],
  exports: [AccessService, PasswordService],
})
export class AuthModule {}
