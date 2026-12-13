import { Controller, Get, Query, StreamableFile } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiOkResponse, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import {
  cashReportSchema,
  PERMISSIONS,
  purchaseReportSchema,
  reportQuerySchema,
  salesReportSchema,
  stockReportSchema,
  type AuthUser,
  type CashReport,
  type PurchaseReport,
  type ReportQuery,
  type SalesReport,
  type StockReport,
} from '@bag-erp/shared';
import { responseSchema } from '../../common/openapi/zod-schema.js';
import { XLSX_TYPE } from '../../common/spreadsheet/write-sheet.js';
import { RequireGlobalPermissions, RequirePermissions } from '../auth/access.decorators.js';
import { ReportsService } from './reports.service.js';

/** Reports over the locations where the reader may see sales. */
@ApiTags('reports')
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @RequirePermissions(PERMISSIONS.SALE_VIEW)
  @Get('sales')
  @ApiOperation({
    operationId: 'getSalesReport',
    summary: 'Sales for a period, compared with the period before, broken down several ways',
  })
  @ApiOkResponse({ schema: responseSchema(salesReportSchema) })
  sales(
    @CurrentUser() actor: AuthUser,
    @Query({ schema: reportQuerySchema }) query: ReportQuery,
  ): Promise<SalesReport> {
    return this.reports.sales(actor, query);
  }

  @RequirePermissions(PERMISSIONS.STOCK_VIEW)
  @Get('stock')
  @ApiOperation({
    operationId: 'getStockReport',
    summary: 'Stock on hand, what moved and why, transfers, and what is running low',
  })
  @ApiOkResponse({ schema: responseSchema(stockReportSchema) })
  stock(
    @CurrentUser() actor: AuthUser,
    @Query({ schema: reportQuerySchema }) query: ReportQuery,
  ): Promise<StockReport> {
    return this.reports.stock(actor, query);
  }

  /** Purchases belong to the whole business and show what things cost. */
  @RequireGlobalPermissions(PERMISSIONS.PURCHASE_VIEW, PERMISSIONS.COST_VIEW)
  @Get('purchases')
  @ApiOperation({
    operationId: 'getPurchaseReport',
    summary: 'Bills received, returns and payments, and what is owed to each supplier',
  })
  @ApiOkResponse({ schema: responseSchema(purchaseReportSchema) })
  purchases(@Query({ schema: reportQuerySchema }) query: ReportQuery): Promise<PurchaseReport> {
    return this.reports.purchases(query);
  }

  @RequirePermissions(PERMISSIONS.SALE_VIEW)
  @Get('cash')
  @ApiOperation({
    operationId: 'getCashReport',
    summary: 'Cash in the drawers, day by day: taken, paid out, expected and counted',
  })
  @ApiOkResponse({ schema: responseSchema(cashReportSchema) })
  cash(
    @CurrentUser() actor: AuthUser,
    @Query({ schema: reportQuerySchema }) query: ReportQuery,
  ): Promise<CashReport> {
    return this.reports.cash(actor, query);
  }

  @RequirePermissions(PERMISSIONS.SALE_VIEW)
  @Get('sales/export')
  @ApiOperation({ operationId: 'exportSalesReport', summary: 'The sales report as Excel' })
  @ApiProduces(XLSX_TYPE)
  @ApiOkResponse({ description: 'An Excel workbook.' })
  async export(
    @CurrentUser() actor: AuthUser,
    @Query({ schema: reportQuerySchema }) query: ReportQuery,
  ): Promise<StreamableFile> {
    const { file, fileName } = await this.reports.salesWorkbook(actor, query);
    return new StreamableFile(file, {
      type: XLSX_TYPE,
      disposition: `attachment; filename="${fileName}"`,
    });
  }
}
