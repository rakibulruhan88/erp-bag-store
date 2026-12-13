import { parseImport, type ImportCell } from './import-parser.js';

const TITLES = [
  'Product name',
  'Category',
  'Sub-category',
  'Brand',
  'Description',
  'Color',
  'Size',
  'Material',
  'Retail price',
  'Wholesale price',
  'Barcode',
];

const row = (values: Partial<Record<string, ImportCell>>): ImportCell[] =>
  TITLES.map((title) => values[title] ?? null);

const parse = (...rows: Array<Partial<Record<string, ImportCell>>>) =>
  parseImport([TITLES, ...rows.map(row)]);

const bag = { 'Product name': 'School Bag', Category: 'Backpack', 'Retail price': '1500' };

describe('parseImport', () => {
  it('groups rows with the same name into one product with its variants', () => {
    const result = parse(
      { ...bag, Brand: 'Padma', Color: 'Black', 'Wholesale price': '1200' },
      { 'Product name': 'school bag', Color: 'Blue', 'Retail price': '1,600' },
      { 'Product name': 'Travel Duffel', Category: 'Travel', 'Retail price': '৳ ২৫০০.৫' },
    );

    expect(result.issues).toEqual([]);
    expect(
      result.products.map((product) => [product.name, product.brand, product.variants.length]),
    ).toEqual([
      ['School Bag', 'Padma', 2],
      ['Travel Duffel', null, 1],
    ]);
    expect(
      result.products[0]?.variants.map((variant) => [
        variant.color,
        variant.retailPrice,
        variant.wholesalePrice,
      ]),
    ).toEqual([
      ['Black', '1500.00', '1200.00'],
      ['Blue', '1600.00', null],
    ]);
    // Bangla digits and the taka sign are understood.
    expect(result.products[1]?.variants[0]?.retailPrice).toBe('2500.50');
  });

  it('reads columns by title, in any order and case, and names those it ignores', () => {
    const result = parseImport([
      ['RETAIL PRICE', 'category ', 'Product Name*', 'Colour', 'Notes'],
      ['900', 'Wallet', 'Slim Wallet', 'Brown', 'ignore me'],
    ]);

    expect(result.missingColumns).toEqual([]);
    expect(result.ignoredColumns).toEqual(['Notes']);
    expect(result.products[0]).toMatchObject({ name: 'Slim Wallet', category: 'Wallet' });
    expect(result.products[0]?.variants[0]).toMatchObject({
      color: 'Brown',
      retailPrice: '900.00',
    });
  });

  it('names the required columns that are missing', () => {
    expect(
      parseImport([
        ['Product name', 'Color'],
        ['Bag', 'Red'],
      ]).missingColumns,
    ).toEqual(['Category', 'Retail price']);
  });

  it('skips empty rows but keeps row numbers as the spreadsheet shows them', () => {
    const result = parse(bag, {}, { ...bag, Color: 'Red', 'Retail price': 'free' });

    expect(result.issues).toEqual([
      { row: 4, column: 'Retail price', issue: 'INVALID_PRICE', value: 'free' },
    ]);
  });

  it('finds the problems in each row', () => {
    const result = parse(
      { 'Product name': 'X', Category: 'Backpack', 'Retail price': '0' },
      { ...bag, 'Product name': 'No Category', Category: null },
      { ...bag, 'Wholesale price': '1600' },
      { ...bag, Color: 'Red', Barcode: 'P00042-01' },
      { ...bag, Color: 'Blue', Barcode: 'AB' },
      { ...bag, Color: 'Green', Barcode: '8901234567890' },
      { ...bag, Color: 'Pink', Barcode: '8901234567890' },
      { ...bag, Color: 'green' },
      { ...bag, Color: 'Grey', Category: 'Travel' },
      { Category: 'Backpack', 'Retail price': '100' },
    );

    expect(result.issues.map((issue) => [issue.row, issue.column, issue.issue])).toEqual([
      [2, 'Product name', 'TOO_SHORT'],
      [2, 'Retail price', 'ZERO_PRICE'],
      [3, 'Category', 'REQUIRED'],
      [4, 'Wholesale price', 'WHOLESALE_ABOVE_RETAIL'],
      [5, 'Barcode', 'BARCODE_LIKE_SKU'],
      [6, 'Barcode', 'INVALID_BARCODE'],
      [8, 'Barcode', 'DUPLICATE_BARCODE'],
      [9, null, 'DUPLICATE_VARIANT'],
      [10, 'Category', 'CONFLICTING_VALUE'],
      [11, 'Product name', 'REQUIRED'],
    ]);
  });
});
