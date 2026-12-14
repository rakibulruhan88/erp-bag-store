import { Module } from '@nestjs/common';
import { FieldCipher } from '../../common/crypto/field-cipher.js';
import { AuthModule } from '../auth/auth.module.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { CustomersModule } from '../customers/customers.module.js';
import { InventoryModule } from '../inventory/inventory.module.js';
import { PromotionsModule } from '../promotions/promotions.module.js';
import { SettingsModule } from '../settings/settings.module.js';
import { SmsModule } from '../sms/sms.module.js';
import { ApprovalsService } from './approvals.service.js';
import { DaySummaryService } from './day-summary.service.js';
import { SaleReturnsService } from './sale-returns.service.js';
import { SalesController } from './sales.controller.js';
import { SalesService } from './sales.service.js';
import { ShiftsService } from './shifts.service.js';
import { ApprovalRequestsController } from './approval-requests.controller.js';
import { ApprovalRequestsService } from './approval-requests.service.js';

@Module({
  imports: [
    AuthModule,
    CatalogModule,
    CustomersModule,
    InventoryModule,
    PromotionsModule,
    SettingsModule,
    SmsModule,
  ],
  controllers: [SalesController, ApprovalRequestsController],
  exports: [ShiftsService],
  providers: [
    FieldCipher,
    SalesService,
    SaleReturnsService,
    ShiftsService,
    ApprovalsService,
    ApprovalRequestsService,
    DaySummaryService,
  ],
})
export class SalesModule {}
