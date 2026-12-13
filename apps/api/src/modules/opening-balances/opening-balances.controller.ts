import {
  Controller,
  Get,
  HttpCode,
  Post,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import {
  ApiBody,
  ApiConsumes,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import {
  balanceSheetPreviewSchema,
  balanceSheetResultSchema,
  PERMISSIONS,
  type AuthUser,
  type BalanceSheetPreview,
  type BalanceSheetResult,
} from '@bag-erp/shared';
import { responseSchema } from '../../common/openapi/zod-schema.js';
import { SheetUpload, sheetBody, type UploadedSheet } from '../../common/spreadsheet/upload.js';
import { XLSX_TYPE } from '../../common/spreadsheet/write-sheet.js';
import { RequireGlobalPermissions, SecondStepIfSetUp } from '../auth/access.decorators.js';
import { OpeningBalancesService } from './opening-balances.service.js';

const download = ({ file, fileName }: { file: Buffer; fileName: string }) =>
  new StreamableFile(file, { type: XLSX_TYPE, disposition: `attachment; filename="${fileName}"` });

/** Customers and suppliers from the paper books, with what was owed, from a spreadsheet. */
@ApiTags('opening-balances')
@Controller('opening-balances')
export class OpeningBalancesController {
  constructor(private readonly balances: OpeningBalancesService) {}

  @RequireGlobalPermissions(PERMISSIONS.CUSTOMER_MANAGE)
  @Get('customers/template')
  @ApiOperation({
    operationId: 'getCustomerBalancesSheet',
    summary: 'The sheet to fill in with customers and their opening balances',
  })
  @ApiProduces(XLSX_TYPE)
  @ApiOkResponse({ description: 'An Excel workbook.' })
  async customersTemplate(@CurrentUser() actor: AuthUser): Promise<StreamableFile> {
    return download(await this.balances.template(actor, 'customers'));
  }

  @RequireGlobalPermissions(PERMISSIONS.CUSTOMER_MANAGE)
  @Post('customers/preview')
  @HttpCode(200)
  @UseInterceptors(SheetUpload())
  @ApiOperation({
    operationId: 'previewCustomerBalances',
    summary: 'Check a filled customers sheet; nothing is saved',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody(sheetBody)
  @ApiOkResponse({ schema: responseSchema(balanceSheetPreviewSchema) })
  previewCustomers(
    @CurrentUser() actor: AuthUser,
    @UploadedFile() file?: UploadedSheet,
  ): Promise<BalanceSheetPreview> {
    return this.balances.preview(actor, 'customers', file?.buffer);
  }

  @SecondStepIfSetUp()
  @RequireGlobalPermissions(PERMISSIONS.CUSTOMER_MANAGE)
  @Post('customers')
  @HttpCode(200)
  @UseInterceptors(SheetUpload())
  @ApiOperation({
    operationId: 'enterCustomerBalances',
    summary: 'Add every customer in a filled sheet, with their opening balances',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody(sheetBody)
  @ApiOkResponse({ schema: responseSchema(balanceSheetResultSchema) })
  enterCustomers(
    @CurrentUser() actor: AuthUser,
    @UploadedFile() file?: UploadedSheet,
  ): Promise<BalanceSheetResult> {
    return this.balances.enter(actor, 'customers', file?.buffer, file?.originalname ?? '');
  }

  @RequireGlobalPermissions(PERMISSIONS.PURCHASE_ORDER)
  @Get('suppliers/template')
  @ApiOperation({
    operationId: 'getSupplierBalancesSheet',
    summary: 'The sheet to fill in with suppliers and their opening balances',
  })
  @ApiProduces(XLSX_TYPE)
  @ApiOkResponse({ description: 'An Excel workbook.' })
  async suppliersTemplate(@CurrentUser() actor: AuthUser): Promise<StreamableFile> {
    return download(await this.balances.template(actor, 'suppliers'));
  }

  @RequireGlobalPermissions(PERMISSIONS.PURCHASE_ORDER)
  @Post('suppliers/preview')
  @HttpCode(200)
  @UseInterceptors(SheetUpload())
  @ApiOperation({
    operationId: 'previewSupplierBalances',
    summary: 'Check a filled suppliers sheet; nothing is saved',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody(sheetBody)
  @ApiOkResponse({ schema: responseSchema(balanceSheetPreviewSchema) })
  previewSuppliers(
    @CurrentUser() actor: AuthUser,
    @UploadedFile() file?: UploadedSheet,
  ): Promise<BalanceSheetPreview> {
    return this.balances.preview(actor, 'suppliers', file?.buffer);
  }

  @SecondStepIfSetUp()
  @RequireGlobalPermissions(PERMISSIONS.PURCHASE_ORDER)
  @Post('suppliers')
  @HttpCode(200)
  @UseInterceptors(SheetUpload())
  @ApiOperation({
    operationId: 'enterSupplierBalances',
    summary: 'Add every supplier in a filled sheet, with their opening balances',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody(sheetBody)
  @ApiOkResponse({ schema: responseSchema(balanceSheetResultSchema) })
  enterSuppliers(
    @CurrentUser() actor: AuthUser,
    @UploadedFile() file?: UploadedSheet,
  ): Promise<BalanceSheetResult> {
    return this.balances.enter(actor, 'suppliers', file?.buffer, file?.originalname ?? '');
  }
}
