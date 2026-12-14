import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { InventoryModule } from '../inventory/inventory.module.js';
import { StockTransfersController } from './stock-transfers.controller.js';
import { StockTransfersService } from './stock-transfers.service.js';
import { TransferEventsService } from './transfer-events.service.js';
import { SettingsModule } from '../settings/settings.module.js';

@Module({
  imports: [CatalogModule, InventoryModule, SettingsModule],
  controllers: [StockTransfersController],
  providers: [StockTransfersService, TransferEventsService],
})
export class StockTransfersModule {}
