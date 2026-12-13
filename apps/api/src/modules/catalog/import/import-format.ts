/**
 * The columns of the product import file, in the order the example file
 * lists them. Files are read by column title, so the order in a person's
 * file does not matter, and titles match whatever their case or spacing.
 */
export const IMPORT_COLUMNS = {
  name: 'Product name',
  category: 'Category',
  subCategory: 'Sub-category',
  brand: 'Brand',
  description: 'Description',
  color: 'Color',
  size: 'Size',
  material: 'Material',
  retailPrice: 'Retail price',
  wholesalePrice: 'Wholesale price',
  barcode: 'Barcode',
} as const;

export type ImportField = keyof typeof IMPORT_COLUMNS;

export const REQUIRED_COLUMNS: ImportField[] = ['name', 'category', 'retailPrice'];

/** Other spellings people use for a title. */
const ALIASES: Record<string, ImportField> = {
  colour: 'color',
  subcategory: 'subCategory',
  'sub category': 'subCategory',
  price: 'retailPrice',
  name: 'name',
};

export const normalizeTitle = (title: string): string =>
  title.replace(/\*/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

export function fieldOf(title: string): ImportField | undefined {
  const normal = normalizeTitle(title);
  const exact = (Object.keys(IMPORT_COLUMNS) as ImportField[]).find(
    (field) => normalizeTitle(IMPORT_COLUMNS[field]) === normal,
  );
  return exact ?? ALIASES[normal];
}

/** The name of the sheet products are read from. Without it, the first sheet is read. */
export const PRODUCTS_SHEET = 'Products';
