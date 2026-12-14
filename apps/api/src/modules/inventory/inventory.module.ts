import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { AdjustmentsService } from './adjustments.service.js';
import { InventoryController } from './inventory.controller.js';
import { InventoryService } from './inventory.service.js';
import { ReconciliationRunsService } from './reconciliation-runs.service.js';
import { StockCountsController } from './stock-counts.controller.js';
import { StockCountsService } from './stock-counts.service.js';
import { StockQueryService } from './stock-query.service.js';
import { StockSheetsController } from './stock-sheets.controller.js';
import { StockSheetsService } from './stock-sheets.service.js';
import { StockValueService } from './stock-value.service.js';
import { SettingsModule } from '../settings/settings.module.js';

@Module({
  imports: [CatalogModule, SettingsModule],
  controllers: [InventoryController, StockCountsController, StockSheetsController],
  providers: [
    InventoryService,
    AdjustmentsService,
    StockCountsService,
    StockQueryService,
    StockValueService,
    ReconciliationRunsService,
    StockSheetsService,
  ],
  exports: [InventoryService, ReconciliationRunsService],
})
export class InventoryModule {}
