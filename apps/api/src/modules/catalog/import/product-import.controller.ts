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
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBody,
  type ApiBodyOptions,
  ApiConsumes,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import {
  IMPORT_MAX_BYTES,
  importPreviewSchema,
  importResultSchema,
  PERMISSIONS,
  type AuthUser,
  type ImportPreview,
  type ImportResult,
  productUpdatePreviewSchema,
  productUpdateResultSchema,
  type ProductUpdatePreview,
  type ProductUpdateResult,
} from '@bag-erp/shared';
import { responseSchema } from '../../../common/openapi/zod-schema.js';
import { RequireGlobalPermissions } from '../../auth/access.decorators.js';
import { importTemplate } from './import-template.js';
import { XLSX_TYPE } from '../../../common/spreadsheet/write-sheet.js';
import { ProductExportService } from './product-export.service.js';
import { ProductImportService } from './product-import.service.js';
import { ProductUpdateService } from './product-update.service.js';

/** Held in memory: an import file is small, and is read whole. */
const uploadLimits = FileInterceptor('file', {
  limits: { fileSize: IMPORT_MAX_BYTES, files: 1, fields: 0, parts: 1 },
});

const fileBody: ApiBodyOptions = {
  schema: {
    type: 'object',
    required: ['file'],
    properties: { file: { type: 'string', format: 'binary' } },
  },
};

interface UploadedSheet {
  buffer: Buffer;
  originalname: string;
}

@ApiTags('catalog')
@Controller('catalog/import')
export class ProductImportController {
  constructor(
    private readonly imports: ProductImportService,
    private readonly updates: ProductUpdateService,
  ) {}

  @RequireGlobalPermissions(PERMISSIONS.CATALOG_MANAGE)
  @Get('template')
  @ApiOperation({ operationId: 'getImportTemplate', summary: 'The example import file' })
  @ApiProduces('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  @ApiOkResponse({ description: 'An Excel workbook with example rows and instructions.' })
  async template(): Promise<StreamableFile> {
    return new StreamableFile(await importTemplate(), {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      disposition: 'attachment; filename="product-import-example.xlsx"',
    });
  }

  @RequireGlobalPermissions(PERMISSIONS.CATALOG_MANAGE)
  @Post('preview')
  @HttpCode(200)
  @UseInterceptors(uploadLimits)
  @ApiOperation({ operationId: 'previewImport', summary: 'Check an import file; nothing is saved' })
  @ApiConsumes('multipart/form-data')
  @ApiBody(fileBody)
  @ApiOkResponse({ schema: responseSchema(importPreviewSchema) })
  preview(@UploadedFile() file?: UploadedSheet): Promise<ImportPreview> {
    return this.imports.preview(file?.buffer);
  }

  @RequireGlobalPermissions(PERMISSIONS.CATALOG_MANAGE)
  @Post()
  @HttpCode(200)
  @UseInterceptors(uploadLimits)
  @ApiOperation({ operationId: 'importProducts', summary: 'Create the products in an import file' })
  @ApiConsumes('multipart/form-data')
  @ApiBody(fileBody)
  @ApiOkResponse({ schema: responseSchema(importResultSchema) })
  import(
    @CurrentUser() actor: AuthUser,
    @UploadedFile() file?: UploadedSheet,
  ): Promise<ImportResult> {
    return this.imports.import(actor, file?.buffer, file?.originalname ?? '');
  }

  @RequireGlobalPermissions(PERMISSIONS.CATALOG_MANAGE)
  @Post('update/preview')
  @HttpCode(200)
  @UseInterceptors(uploadLimits)
  @ApiOperation({
    operationId: 'previewProductUpdate',
    summary: 'Check a sheet of price and barcode changes; nothing is saved',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody(fileBody)
  @ApiOkResponse({ schema: responseSchema(productUpdatePreviewSchema) })
  previewUpdate(@UploadedFile() file?: UploadedSheet): Promise<ProductUpdatePreview> {
    return this.updates.preview(file?.buffer);
  }

  /** Changing prices also needs the price permission; the service checks it. */
  @RequireGlobalPermissions(PERMISSIONS.CATALOG_MANAGE)
  @Post('update')
  @HttpCode(200)
  @UseInterceptors(uploadLimits)
  @ApiOperation({
    operationId: 'updateProducts',
    summary: 'Change prices and barcodes of existing variants from a sheet',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody(fileBody)
  @ApiOkResponse({ schema: responseSchema(productUpdateResultSchema) })
  update(
    @CurrentUser() actor: AuthUser,
    @UploadedFile() file?: UploadedSheet,
  ): Promise<ProductUpdateResult> {
    return this.updates.apply(actor, file?.buffer, file?.originalname ?? '');
  }
}

@ApiTags('catalog')
@Controller('catalog/export')
export class ProductExportController {
  constructor(private readonly exports: ProductExportService) {}

  @RequireGlobalPermissions(PERMISSIONS.CATALOG_MANAGE)
  @Get('catalogue')
  @ApiOperation({ operationId: 'exportCatalogue', summary: 'Every variant, as an editable sheet' })
  @ApiProduces(XLSX_TYPE)
  @ApiOkResponse({ description: 'An Excel workbook.' })
  async catalogue(@CurrentUser() actor: AuthUser): Promise<StreamableFile> {
    const { file, fileName } = await this.exports.catalogue(actor);
    return new StreamableFile(file, {
      type: XLSX_TYPE,
      disposition: `attachment; filename="${fileName}"`,
    });
  }

  @RequireGlobalPermissions(PERMISSIONS.CATALOG_MANAGE)
  @Get('price-list')
  @ApiOperation({ operationId: 'exportPriceList', summary: 'What is on sale, and its prices' })
  @ApiProduces(XLSX_TYPE)
  @ApiOkResponse({ description: 'An Excel workbook.' })
  async priceList(@CurrentUser() actor: AuthUser): Promise<StreamableFile> {
    const { file, fileName } = await this.exports.priceList(actor);
    return new StreamableFile(file, {
      type: XLSX_TYPE,
      disposition: `attachment; filename="${fileName}"`,
    });
  }
}
