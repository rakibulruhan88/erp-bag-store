import { FileInterceptor } from '@nestjs/platform-express';
import type { ApiBodyOptions } from '@nestjs/swagger';
import { IMPORT_MAX_BYTES } from '@bag-erp/shared';

/** Held in memory: a spreadsheet to import is small, and is read whole. */
export const SheetUpload = () =>
  FileInterceptor('file', {
    limits: { fileSize: IMPORT_MAX_BYTES, files: 1, fields: 0, parts: 1 },
  });

export const sheetBody: ApiBodyOptions = {
  schema: {
    type: 'object',
    required: ['file'],
    properties: { file: { type: 'string', format: 'binary' } },
  },
};

export interface UploadedSheet {
  buffer: Buffer;
  originalname: string;
}
