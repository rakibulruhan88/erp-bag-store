import { Module } from '@nestjs/common';
import { InventoryModule } from '../inventory/inventory.module.js';
import { JobsService } from './jobs.service.js';

@Module({ imports: [InventoryModule], providers: [JobsService], exports: [JobsService] })
export class JobsModule {}
