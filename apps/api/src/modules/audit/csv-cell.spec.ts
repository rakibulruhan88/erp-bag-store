import { describe, expect, it } from 'vitest';
import { csvCell } from './audit-query.service.js';

describe('csvCell', () => {
  it('quotes every cell and doubles inner quotes', () => {
    expect(csvCell('sale.create')).toBe('"sale.create"');
    expect(csvCell('{"a":"b"}')).toBe('"{""a"":""b""}"');
    expect(csvCell(null)).toBe('""');
  });

  it('keeps a spreadsheet from running a value as a formula', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe('"\'=HYPERLINK(""x"")"');
    expect(csvCell('+880')).toBe('"\'+880"');
    expect(csvCell('-1')).toBe('"\'-1"');
    expect(csvCell('@SUM(A1)')).toBe('"\'@SUM(A1)"');
  });
});
