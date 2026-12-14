import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { InventoryModule } from '../inventory/inventory.module.js';
import { GoodsReceiptsService } from './goods-receipts.service.js';
import { PurchaseOrdersService } from './purchase-orders.service.js';
import {
  GoodsReceiptsController,
  PurchaseOrdersController,
  SupplierPaymentsController,
  SuppliersController,
} from './purchasing.controller.js';
import { ProductionReceiptsService } from './production-receipts.service.js';
import { PurchaseReturnsService } from './purchase-returns.service.js';
import { RestockService } from './restock.service.js';
import {
  ProductionReceiptsController,
  PurchaseReturnsController,
  RestockController,
} from './returns-production.controller.js';
import { SupplierLedger } from './supplier-ledger.js';
import { SupplierPaymentsService } from './supplier-payments.service.js';
import { SuppliersService } from './suppliers.service.js';
import { SettingsModule } from '../settings/settings.module.js';

@Module({
  imports: [CatalogModule, InventoryModule, SettingsModule],
  controllers: [
    SuppliersController,
    SupplierPaymentsController,
    PurchaseOrdersController,
    GoodsReceiptsController,
    PurchaseReturnsController,
    ProductionReceiptsController,
    RestockController,
  ],
  providers: [
    SupplierLedger,
    SuppliersService,
    SupplierPaymentsService,
    PurchaseOrdersService,
    GoodsReceiptsService,
    PurchaseReturnsService,
    ProductionReceiptsService,
    RestockService,
  ],
  exports: [SuppliersService],
})
export class PurchasingModule {}
