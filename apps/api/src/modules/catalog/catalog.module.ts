import { Module } from '@nestjs/common';
import { CountersService } from './counters.service.js';
import {
  ProductExportController,
  ProductImportController,
} from './import/product-import.controller.js';
import { ProductExportService } from './import/product-export.service.js';
import { ProductUpdateService } from './import/product-update.service.js';
import { ProductImportService } from './import/product-import.service.js';
import { MasterDataController } from './master-data.controller.js';
import { MasterDataService } from './master-data.service.js';
import { ProductsController } from './products.controller.js';
import { ProductsService } from './products.service.js';

@Module({
  controllers: [
    MasterDataController,
    ProductsController,
    ProductImportController,
    ProductExportController,
  ],
  providers: [
    CountersService,
    MasterDataService,
    ProductsService,
    ProductImportService,
    ProductUpdateService,
    ProductExportService,
  ],
  exports: [CountersService],
})
export class CatalogModule {}
