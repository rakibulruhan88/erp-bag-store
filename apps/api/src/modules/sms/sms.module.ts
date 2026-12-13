import { Module } from '@nestjs/common';
import { FieldCipher } from '../../common/crypto/field-cipher.js';
import { JobsModule } from '../jobs/jobs.module.js';
import { SettingsModule } from '../settings/settings.module.js';
import { CustomerReminderController, SmsController } from './sms.controller.js';
import { SmsService } from './sms.service.js';

@Module({
  imports: [JobsModule, SettingsModule],
  controllers: [SmsController, CustomerReminderController],
  providers: [FieldCipher, SmsService],
  exports: [SmsService],
})
export class SmsModule {}
