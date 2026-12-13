import { Injectable } from '@nestjs/common';
import { variantLabel, type AuthUser } from '@bag-erp/shared';
import { sheetBuffer, type OutCell } from '../../../common/spreadsheet/write-sheet.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { datedFileName, TransfersService } from '../../transfers/transfers.service.js';
import { IMPORT_COLUMNS } from './import-format.js';

const OPTION = { select: { name: true } } as const;

/** The SKU column every sheet that identifies a variant uses. */
export const SKU_COLUMN = 'SKU';
export const STATUS_COLUMN = 'Status';

/**
 * The catalogue as spreadsheets. The full catalogue uses the import file's
 * column titles plus the SKU, so it can be edited and sent back to update
 * prices and barcodes.
 */
@Injectable()
export class ProductExportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly transfers: TransfersService,
  ) {}

  async catalogue(actor: AuthUser): Promise<{ file: Buffer; fileName: string }> {
    const variants = await this.prisma.productVariant.findMany({
      orderBy: [{ product: { code: 'asc' } }, { position: 'asc' }],
      select: {
        sku: true,
        barcode: true,
        retailPrice: true,
        wholesalePrice: true,
        isActive: true,
        color: OPTION,
        size: OPTION,
        material: OPTION,
        product: {
          select: {
            name: true,
            description: true,
            isActive: true,
            brand: OPTION,
            category: { select: { name: true, parent: OPTION } },
          },
        },
      },
    });
    const rows: OutCell[][] = variants.map((variant) => {
      const category = variant.product.category;
      return [
        variant.sku,
        variant.product.name,
        category.parent ? category.parent.name : category.name,
        category.parent ? category.name : null,
        variant.product.brand?.name ?? null,
        variant.product.description,
        variant.color?.name ?? null,
        variant.size?.name ?? null,
        variant.material?.name ?? null,
        variant.retailPrice.toNumber(),
        variant.wholesalePrice?.toNumber() ?? null,
        variant.barcode,
        variant.isActive && variant.product.isActive ? 'Active' : 'Off',
      ];
    });
    const file = await sheetBuffer(
      'Products',
      [
        { title: SKU_COLUMN, width: 13 },
        { title: IMPORT_COLUMNS.name, width: 28 },
        { title: IMPORT_COLUMNS.category, width: 16 },
        { title: IMPORT_COLUMNS.subCategory, width: 16 },
        { title: IMPORT_COLUMNS.brand, width: 14 },
        { title: IMPORT_COLUMNS.description, width: 40 },
        { title: IMPORT_COLUMNS.color, width: 12 },
        { title: IMPORT_COLUMNS.size, width: 12 },
        { title: IMPORT_COLUMNS.material, width: 14 },
        { title: IMPORT_COLUMNS.retailPrice, width: 13, fillIn: true },
        { title: IMPORT_COLUMNS.wholesalePrice, width: 15, fillIn: true },
        { title: IMPORT_COLUMNS.barcode, width: 18, fillIn: true },
        { title: STATUS_COLUMN, width: 9 },
      ],
      rows,
    );
    const fileName = datedFileName('catalogue');
    await this.transfers.record({
      kind: 'CATALOGUE',
      fileName,
      rows: rows.length,
      userId: actor.id,
    });
    return { file, fileName };
  }

  /** What is on sale and for how much: active variants only. */
  async priceList(actor: AuthUser): Promise<{ file: Buffer; fileName: string }> {
    const variants = await this.prisma.productVariant.findMany({
      where: { isActive: true, product: { isActive: true } },
      orderBy: [{ product: { name: 'asc' } }, { position: 'asc' }],
      select: {
        sku: true,
        barcode: true,
        retailPrice: true,
        wholesalePrice: true,
        color: OPTION,
        size: OPTION,
        material: OPTION,
        product: { select: { name: true } },
      },
    });
    const rows: OutCell[][] = variants.map((variant) => [
      variant.product.name,
      variantLabel(variant) || null,
      variant.sku,
      variant.barcode,
      variant.retailPrice.toNumber(),
      variant.wholesalePrice?.toNumber() ?? null,
    ]);
    const file = await sheetBuffer(
      'Price list',
      [
        { title: IMPORT_COLUMNS.name, width: 30 },
        { title: 'Variant', width: 20 },
        { title: SKU_COLUMN, width: 13 },
        { title: IMPORT_COLUMNS.barcode, width: 18 },
        { title: IMPORT_COLUMNS.retailPrice, width: 13 },
        { title: IMPORT_COLUMNS.wholesalePrice, width: 15 },
      ],
      rows,
    );
    const fileName = datedFileName('price-list');
    await this.transfers.record({
      kind: 'PRICE_LIST',
      fileName,
      rows: rows.length,
      userId: actor.id,
    });
    return { file, fileName };
  }
}
