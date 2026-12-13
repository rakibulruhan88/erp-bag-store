import { HttpStatus } from '@nestjs/common';
import { IMPORT_MAX_ROWS } from '@bag-erp/shared';
import { unzipSync } from 'fflate';
import readXlsxFile from 'read-excel-file/node';
import { rejection } from '../errors/reject.js';

/** A cell as the reader gives it; numbers stay text, exactly as written. */
export type SheetCell = string | number | boolean | Date | null;

/** An `.xlsx` file is a zip archive; this is how much it may hold once unpacked. */
const MAX_UNPACKED_BYTES = 60 * 1024 * 1024;

const notXlsx = () =>
  rejection(
    HttpStatus.BAD_REQUEST,
    'IMPORT_NOT_XLSX',
    'Send an Excel Workbook (.xlsx). Older .xls files and CSV are not read.',
  );

/**
 * The rows of one sheet of an uploaded workbook (the one named `sheetName`,
 * else the first), title row included. Refuses anything that is not a
 * workbook, unpacks to more than it should, or has no rows or too many.
 */
export async function readSheetRows(
  file: Buffer | undefined,
  sheetName?: string,
): Promise<SheetCell[][]> {
  if (!file || file.length === 0) {
    throw rejection(HttpStatus.BAD_REQUEST, 'FILE_MISSING', 'Send one file in the "file" field');
  }
  // Zip archives start "PK\x03\x04"; anything else is not a workbook.
  if (file.subarray(0, 4).toString('latin1') !== 'PK\u0003\u0004') {
    throw notXlsx();
  }
  // A small archive can unpack into something huge; its own table of
  // contents says how big, so look before unpacking.
  let unpacked = 0;
  try {
    unzipSync(new Uint8Array(file), {
      filter: (entry) => {
        unpacked += entry.originalSize;
        return false;
      },
    });
  } catch {
    throw notXlsx();
  }
  if (unpacked > MAX_UNPACKED_BYTES) {
    throw rejection(HttpStatus.PAYLOAD_TOO_LARGE, 'FILE_TOO_LARGE', 'The workbook is too large');
  }

  let sheets: Array<{ sheet: string; data: SheetCell[][] }>;
  try {
    sheets = await readXlsxFile<string>(file, { trim: true, parseNumber: (text) => text });
  } catch {
    throw notXlsx();
  }
  const wanted = sheetName?.toLowerCase();
  const sheet = sheets.find((item) => item.sheet.toLowerCase() === wanted) ?? sheets[0];
  const rows = sheet?.data ?? [];
  if (rows.length < 2) {
    throw rejection(
      HttpStatus.BAD_REQUEST,
      'IMPORT_EMPTY',
      'The sheet has no rows under the titles',
    );
  }
  if (rows.length - 1 > IMPORT_MAX_ROWS) {
    throw rejection(
      HttpStatus.BAD_REQUEST,
      'IMPORT_TOO_MANY_ROWS',
      `At most ${IMPORT_MAX_ROWS} rows can be imported at once`,
    );
  }
  return rows;
}
