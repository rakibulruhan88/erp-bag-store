import { Module } from '@nestjs/common';
import { FieldCipher } from '../../common/crypto/field-cipher.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { SettingsModule } from '../settings/settings.module.js';
import { SmsModule } from '../sms/sms.module.js';
import { CustomerLedger } from './customer-ledger.js';
import { CustomerPaymentsService } from './customer-payments.service.js';
import { CustomersController } from './customers.controller.js';
import { CustomersService } from './customers.service.js';

@Module({
  imports: [CatalogModule, SettingsModule, SmsModule],
  controllers: [CustomersController],
  providers: [FieldCipher, CustomerLedger, CustomersService, CustomerPaymentsService],
  exports: [CustomerLedger, CustomersService],
})
export class CustomersModule {}
