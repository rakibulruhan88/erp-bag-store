import writeXlsxFile, { type Row } from 'write-excel-file/node';

export const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export interface SheetColumn {
  title: string;
  width: number;
  /** Shaded to show it is the one to fill in. */
  fillIn?: boolean;
}

/** A cell: text stays text (barcodes would lose digits as numbers), numbers stay numbers. */
export type OutCell = string | number | null;

const TITLE_STYLE = { fontWeight: 'bold', backgroundColor: '#EBEBEB' } as const;
const FILL_IN_STYLE = { fontWeight: 'bold', backgroundColor: '#FFE8B3' } as const;

/** One sheet with a frozen title row, as a workbook. */
export async function sheetBuffer(
  sheet: string,
  columns: SheetColumn[],
  rows: OutCell[][],
  extraSheets: Array<{ sheet: string; data: Row[]; widths: number[] }> = [],
): Promise<Buffer> {
  const data: Row[] = [
    columns.map((column) => ({
      value: column.title,
      ...(column.fillIn ? FILL_IN_STYLE : TITLE_STYLE),
    })),
    ...rows.map((row) =>
      row.map((cell) =>
        cell === null
          ? null
          : typeof cell === 'number'
            ? { value: cell, type: Number }
            : { value: cell, type: String },
      ),
    ),
  ];
  return writeXlsxFile([
    {
      sheet,
      data,
      columns: columns.map((column) => ({ width: column.width })),
      stickyRowsCount: 1,
    },
    ...extraSheets.map((extra) => ({
      sheet: extra.sheet,
      data: extra.data,
      columns: extra.widths.map((width) => ({ width })),
    })),
  ]).toBuffer();
}
