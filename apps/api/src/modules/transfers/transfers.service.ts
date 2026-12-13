import { Injectable } from '@nestjs/common';
import {
  toOffset,
  toPage,
  type DataTransferKind,
  type DataTransferPage,
  type DataTransferQuery,
} from '@bag-erp/shared';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';

const DIRECTION: Record<DataTransferKind, 'IMPORT' | 'EXPORT'> = {
  PRODUCTS_NEW: 'IMPORT',
  PRODUCTS_UPDATE: 'IMPORT',
  OPENING_STOCK: 'IMPORT',
  COUNT_SHEET_IN: 'IMPORT',
  CATALOGUE: 'EXPORT',
  PRICE_LIST: 'EXPORT',
  COUNT_SHEET_OUT: 'EXPORT',
  SALES_REPORT: 'EXPORT',
  CUSTOMER_BALANCES: 'IMPORT',
  SUPPLIER_BALANCES: 'IMPORT',
};

/** Keeps the history of spreadsheets that went in and out. */
@Injectable()
export class TransfersService {
  constructor(private readonly prisma: PrismaService) {}

  /** Records one; inside the caller's transaction when given one. */
  async record(
    entry: {
      kind: DataTransferKind;
      fileName: string;
      rows: number;
      userId: string;
      locationId?: string | null;
    },
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    await (tx ?? this.prisma).dataTransfer.create({
      data: {
        direction: DIRECTION[entry.kind],
        kind: entry.kind,
        // A browser may send a long or odd name; the history keeps a short one.
        fileName: entry.fileName.slice(0, 200) || 'file.xlsx',
        rows: entry.rows,
        userId: entry.userId,
        locationId: entry.locationId ?? null,
      },
    });
  }

  async list(query: DataTransferQuery): Promise<DataTransferPage> {
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.dataTransfer.findMany({
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: {
          id: true,
          direction: true,
          kind: true,
          fileName: true,
          rows: true,
          createdAt: true,
          user: { select: { id: true, fullName: true } },
          location: { select: { id: true, name: true } },
        },
        ...toOffset(query),
      }),
      this.prisma.dataTransfer.count(),
    ]);
    return toPage(
      rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() })),
      total,
      query,
    );
  }
}

/** "catalogue-2026-12-12.xlsx": today's date, so downloads do not overwrite each other. */
export function datedFileName(stem: string): string {
  return `${stem}-${new Date().toISOString().slice(0, 10)}.xlsx`;
}
