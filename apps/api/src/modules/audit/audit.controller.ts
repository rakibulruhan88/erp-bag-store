import { Controller, Get, Query, StreamableFile } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiOkResponse, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import {
  auditExportQuerySchema,
  auditListQuerySchema,
  auditPageSchema,
  PERMISSIONS,
  type AuditExportQuery,
  type AuditListQuery,
  type AuditPage,
  type AuthUser,
} from '@bag-erp/shared';
import { responseSchema } from '../../common/openapi/zod-schema.js';
import { RequirePermissions } from '../auth/access.decorators.js';
import { AuditQueryService } from './audit-query.service.js';

@ApiTags('audit')
@Controller('audit-logs')
export class AuditController {
  constructor(private readonly query: AuditQueryService) {}

  @RequirePermissions(PERMISSIONS.AUDIT_VIEW)
  @Get()
  @ApiOperation({ operationId: 'listAuditLogs', summary: 'Who did what, newest first' })
  @ApiOkResponse({ schema: responseSchema(auditPageSchema) })
  list(
    @CurrentUser() actor: AuthUser,
    @Query({ schema: auditListQuerySchema }) query: AuditListQuery,
  ): Promise<AuditPage> {
    return this.query.list(actor, query);
  }

  @RequirePermissions(PERMISSIONS.AUDIT_VIEW)
  @Get('export')
  @ApiOperation({ operationId: 'exportAuditLogs', summary: 'The audit trail as a CSV file' })
  @ApiProduces('text/csv')
  @ApiOkResponse({ description: 'A CSV file, UTF-8 with a byte-order mark.' })
  async export(
    @CurrentUser() actor: AuthUser,
    @Query({ schema: auditExportQuerySchema }) query: AuditExportQuery,
  ): Promise<StreamableFile> {
    const { file, fileName } = await this.query.csv(actor, query);
    return new StreamableFile(file, {
      type: 'text/csv; charset=utf-8',
      disposition: `attachment; filename="${fileName}"`,
    });
  }
}
