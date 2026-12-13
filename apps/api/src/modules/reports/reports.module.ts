import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { SalesModule } from '../sales/sales.module.js';
import { TransfersModule } from '../transfers/transfers.module.js';
import { ReportsController } from './reports.controller.js';
import { ReportsService } from './reports.service.js';

@Module({
  imports: [AuthModule, SalesModule, TransfersModule],
  controllers: [ReportsController],
  providers: [ReportsService],
})
export class ReportsModule {}
