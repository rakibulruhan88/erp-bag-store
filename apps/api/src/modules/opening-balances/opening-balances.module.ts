import { Module } from '@nestjs/common';
import { CustomersModule } from '../customers/customers.module.js';
import { PurchasingModule } from '../purchasing/purchasing.module.js';
import { TransfersModule } from '../transfers/transfers.module.js';
import { OpeningBalancesController } from './opening-balances.controller.js';
import { OpeningBalancesService } from './opening-balances.service.js';

@Module({
  imports: [CustomersModule, PurchasingModule, TransfersModule],
  controllers: [OpeningBalancesController],
  providers: [OpeningBalancesService],
})
export class OpeningBalancesModule {}
