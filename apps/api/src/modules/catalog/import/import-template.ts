import writeXlsxFile, { type Row } from 'write-excel-file/node';
import {
  IMPORT_COLUMNS,
  PRODUCTS_SHEET,
  REQUIRED_COLUMNS,
  type ImportField,
} from './import-format.js';

const FIELDS = Object.keys(IMPORT_COLUMNS) as ImportField[];

/** Example products, chosen to show every rule: options, shared details, a barcode, a plain product. */
const EXAMPLES: Array<Partial<Record<ImportField, string | number>>> = [
  {
    name: 'Classic School Backpack',
    category: 'Backpack',
    subCategory: 'School',
    brand: 'Padma',
    description: 'Padded straps, two main pockets, fits a 15-inch laptop.',
    color: 'Black',
    size: 'Large',
    material: 'Polyester',
    retailPrice: 1800,
    wholesalePrice: 1500,
  },
  {
    name: 'Classic School Backpack',
    color: 'Black',
    size: 'Medium',
    retailPrice: 1650,
    wholesalePrice: 1380,
  },
  {
    name: 'Classic School Backpack',
    color: 'Blue',
    size: 'Large',
    retailPrice: 1800,
    wholesalePrice: 1500,
  },
  {
    name: 'Leather Office Bag',
    category: 'Office Bag',
    brand: 'Padma',
    description: 'Genuine leather, shoulder strap included.',
    color: 'Brown',
    material: 'Leather',
    retailPrice: 3200,
    wholesalePrice: 2800,
    barcode: '8901234500017',
  },
  {
    name: 'Leather Office Bag',
    color: 'Black',
    material: 'Leather',
    retailPrice: 3200,
    wholesalePrice: 2800,
    barcode: '8901234500024',
  },
  { name: 'Weekend Travel Duffel', category: 'Travel', retailPrice: 2500 },
];

const GUIDE: Array<[ImportField, string, string]> = [
  [
    'name',
    'The product as customers know it. Rows with the same name become variants of one product.',
    'Product-এর নাম। একই নামের কয়েকটা row মানে একই product-এর আলাদা variant (যেমন আলাদা color বা size)।',
  ],
  [
    'category',
    'Required on the first row of each product. A new name is created as a new category.',
    'প্রতিটা product-এর প্রথম row-এ লাগবে। তালিকায় না থাকলে নতুন category তৈরি হবে।',
  ],
  [
    'subCategory',
    'Optional. Created under the category if it is new.',
    'ঐচ্ছিক। নতুন হলে ওই category-র নিচে তৈরি হবে।',
  ],
  ['brand', 'Optional. A new name is created as a new brand.', 'ঐচ্ছিক। নতুন হলে তৈরি হবে।'],
  [
    'description',
    'Optional. Read from the first row of each product.',
    'ঐচ্ছিক। প্রথম row থেকে নেওয়া হয়।',
  ],
  [
    'color',
    'Optional. Color, Size and Material together tell the variants of a product apart.',
    'ঐচ্ছিক। Color, Size আর Material মিলিয়েই একটা variant আরেকটা থেকে আলাদা হয়।',
  ],
  ['size', 'Optional. Such as Large, Medium, 15 inch.', 'ঐচ্ছিক। যেমন Large, Medium, 15 inch।'],
  ['material', 'Optional. Such as Leather, Polyester.', 'ঐচ্ছিক। যেমন Leather, Polyester।'],
  [
    'retailPrice',
    'Required, more than zero. Numbers only, such as 1500 or 1500.50.',
    'লাগবেই, শূন্যের বেশি। শুধু সংখ্যা, যেমন 1500 বা 1500.50।',
  ],
  [
    'wholesalePrice',
    'Optional. Cannot be more than the retail price.',
    'ঐচ্ছিক। খুচরা দামের চেয়ে বেশি হতে পারবে না।',
  ],
  [
    'barcode',
    'Only if the item already has a printed barcode. Format this column as Text so Excel keeps every digit.',
    'Item-এ আগে থেকে ছাপা barcode থাকলেই লিখুন। এই column-টা Text format-এ রাখুন, না হলে Excel সংখ্যা বদলে দিতে পারে।',
  ],
];

const RULES: Array<[string, string]> = [
  [
    'Fill in the "Products" sheet: one row for each variant. Keep the column titles in row 1 as they are.',
    '"Products" sheet-এ লিখুন: প্রতিটা variant-এর জন্য একটা row। প্রথম row-এর column-এর নাম বদলাবেন না।',
  ],
  [
    'Delete the example rows before importing your own products.',
    'নিজের product তোলার আগে উদাহরণের row-গুলো মুছে দিন।',
  ],
  [
    'Product codes and SKUs are given by the software; do not add them.',
    'Product code আর SKU software নিজে বসাবে, file-এ লিখতে হবে না।',
  ],
  [
    'Nothing is saved until you check the preview and press Import. A file with any problem is not imported at all.',
    'Preview দেখে Import চাপার আগে কিছুই save হয় না। File-এ একটাও ভুল থাকলে কিছুই তোলা হবে না, আগে ঠিক করতে হবে।',
  ],
  [
    'Save the file as Excel Workbook (.xlsx), at most 2 MB and 10,000 rows.',
    'File-টা Excel Workbook (.xlsx) হিসেবে save করুন, সর্বোচ্চ 2 MB আর 10,000 row।',
  ],
];

const TITLE_STYLE = { fontWeight: 'bold', backgroundColor: '#EBEBEB' } as const;
const REQUIRED_STYLE = { fontWeight: 'bold', backgroundColor: '#FFE8B3' } as const;

/**
 * The example file people start from: a "Products" sheet with sample rows
 * that pass every check, and a "How to fill" sheet explaining each column in
 * English and Bangla.
 */
export async function importTemplate(): Promise<Buffer> {
  const products: Row[] = [
    FIELDS.map((field) => ({
      value: IMPORT_COLUMNS[field],
      ...(REQUIRED_COLUMNS.includes(field) ? REQUIRED_STYLE : TITLE_STYLE),
    })),
    ...EXAMPLES.map((example) =>
      FIELDS.map((field) => {
        const value = example[field];
        if (value === undefined) {
          return null;
        }
        // Barcodes are text: as numbers Excel would round them.
        return typeof value === 'number' ? { value, type: Number } : { value, type: String };
      }),
    ),
  ];

  const guide: Row[] = [
    [
      {
        value: 'How to fill the Products sheet / Products sheet কীভাবে পূরণ করবেন',
        fontWeight: 'bold',
        fontSize: 14,
      },
    ],
    [],
    ...RULES.map(([english, bangla]): Row => [english, bangla]),
    [],
    [
      { value: 'Column', ...TITLE_STYLE },
      { value: 'Required', ...TITLE_STYLE },
      { value: 'What to write', ...TITLE_STYLE },
      { value: 'কী লিখবেন', ...TITLE_STYLE },
    ],
    ...GUIDE.map(([field, english, bangla]): Row => [
      { value: IMPORT_COLUMNS[field], fontWeight: 'bold' },
      REQUIRED_COLUMNS.includes(field) ? 'Yes / হ্যাঁ' : 'No / না',
      english,
      bangla,
    ]),
  ];

  return writeXlsxFile([
    {
      sheet: PRODUCTS_SHEET,
      data: products,
      columns: [
        { width: 28 },
        { width: 16 },
        { width: 16 },
        { width: 14 },
        { width: 40 },
        { width: 12 },
        { width: 12 },
        { width: 14 },
        { width: 13 },
        { width: 15 },
        { width: 18 },
      ],
      stickyRowsCount: 1,
    },
    {
      sheet: 'How to fill',
      data: guide,
      columns: [{ width: 18 }, { width: 12 }, { width: 70 }, { width: 70 }],
    },
  ]).toBuffer();
}
