import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { LocationsController } from './locations.controller.js';
import { LocationsService } from './locations.service.js';

@Module({
  imports: [AuditModule],
  controllers: [LocationsController],
  providers: [LocationsService],
})
export class LocationsModule {}
