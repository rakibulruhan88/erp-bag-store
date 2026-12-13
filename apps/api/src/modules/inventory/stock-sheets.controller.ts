import {
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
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
  adjustmentSchema,
  countSheetResultSchema,
  itemSheetQuerySchema,
  openingSheetPreviewSchema,
  PERMISSIONS,
  type Adjustment,
  type AuthUser,
  type CountSheetResult,
  type ItemSheetQuery,
  type OpeningSheetPreview,
} from '@bag-erp/shared';
import { idParam } from '../../common/http/id-param.js';
import { responseSchema } from '../../common/openapi/zod-schema.js';
import { SheetUpload, sheetBody, type UploadedSheet } from '../../common/spreadsheet/upload.js';
import { XLSX_TYPE } from '../../common/spreadsheet/write-sheet.js';
import { RequirePermissions, SecondStepIfSetUp } from '../auth/access.decorators.js';
import { StockSheetsService } from './stock-sheets.service.js';

const download = ({ file, fileName }: { file: Buffer; fileName: string }) =>
  new StreamableFile(file, { type: XLSX_TYPE, disposition: `attachment; filename="${fileName}"` });

/**
 * Stock as spreadsheets. The decorators require the permission somewhere;
 * the service checks it at the location.
 */
@ApiTags('inventory')
@Controller('inventory/sheets')
export class StockSheetsController {
  constructor(private readonly sheets: StockSheetsService) {}

  @RequirePermissions(PERMISSIONS.STOCK_OPENING)
  @Get('opening')
  @ApiOperation({
    operationId: 'getOpeningSheet',
    summary: 'Every item, to fill in with opening stock',
  })
  @ApiProduces(XLSX_TYPE)
  @ApiOkResponse({ description: 'An Excel workbook.' })
  async openingSheet(
    @CurrentUser() actor: AuthUser,
    @Query({ schema: itemSheetQuerySchema }) query: ItemSheetQuery,
  ): Promise<StreamableFile> {
    return download(await this.sheets.openingSheet(actor, query.locationId));
  }

  @RequirePermissions(PERMISSIONS.STOCK_ADJUST)
  @Get('count')
  @ApiOperation({ operationId: 'getCountSheet', summary: 'Every item, to fill in while counting' })
  @ApiProduces(XLSX_TYPE)
  @ApiOkResponse({ description: 'An Excel workbook.' })
  async countSheet(
    @CurrentUser() actor: AuthUser,
    @Query({ schema: itemSheetQuerySchema }) query: ItemSheetQuery,
  ): Promise<StreamableFile> {
    return download(await this.sheets.countSheet(actor, query.locationId));
  }

  @RequirePermissions(PERMISSIONS.STOCK_OPENING)
  @Post('opening/preview')
  @HttpCode(200)
  @UseInterceptors(SheetUpload())
  @ApiOperation({
    operationId: 'previewOpeningSheet',
    summary: 'Check a filled opening stock sheet; nothing is saved',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody(sheetBody)
  @ApiOkResponse({ schema: responseSchema(openingSheetPreviewSchema) })
  previewOpening(
    @CurrentUser() actor: AuthUser,
    @Query({ schema: itemSheetQuerySchema }) query: ItemSheetQuery,
    @UploadedFile() file?: UploadedSheet,
  ): Promise<OpeningSheetPreview> {
    return this.sheets.previewOpening(actor, query.locationId, file?.buffer);
  }

  @SecondStepIfSetUp()
  @RequirePermissions(PERMISSIONS.STOCK_OPENING)
  @Post('opening')
  @HttpCode(200)
  @UseInterceptors(SheetUpload())
  @ApiOperation({
    operationId: 'enterOpeningSheet',
    summary: 'Enter a filled opening stock sheet',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody(sheetBody)
  @ApiOkResponse({ schema: responseSchema(adjustmentSchema) })
  enterOpening(
    @CurrentUser() actor: AuthUser,
    @Query({ schema: itemSheetQuerySchema }) query: ItemSheetQuery,
    @UploadedFile() file?: UploadedSheet,
  ): Promise<Adjustment> {
    return this.sheets.enterOpening(
      actor,
      query.locationId,
      file?.buffer,
      file?.originalname ?? '',
    );
  }

  @RequirePermissions(PERMISSIONS.STOCK_ADJUST)
  @Post('count/:countId')
  @HttpCode(200)
  @UseInterceptors(SheetUpload())
  @ApiOperation({
    operationId: 'importCountSheet',
    summary: 'Set what was counted from a filled count sheet',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody(sheetBody)
  @ApiOkResponse({ schema: responseSchema(countSheetResultSchema) })
  importCount(
    @CurrentUser() actor: AuthUser,
    @Param('countId', { schema: idParam }) countId: string,
    @UploadedFile() file?: UploadedSheet,
  ): Promise<CountSheetResult> {
    return this.sheets.importCount(actor, countId, file?.buffer, file?.originalname ?? '');
  }
}
