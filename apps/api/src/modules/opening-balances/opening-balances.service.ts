import { HttpStatus, Injectable } from '@nestjs/common';
import {
  hasGlobalPermission,
  MAX_BALANCE_ROWS,
  normalizeBdPhone,
  PERMISSIONS,
  readAmount,
  readCount,
  type AuthUser,
  type BalanceParty,
  type BalanceSheetPreview,
  type BalanceSheetResult,
  type CreateCustomerInput,
  type CreateSupplierInput,
  type ImportIssue,
} from '@bag-erp/shared';
import { rejection } from '../../common/errors/reject.js';
import { readSheetRows, type SheetCell } from '../../common/spreadsheet/read-sheet.js';
import { sheetBuffer } from '../../common/spreadsheet/write-sheet.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { normalizeTitle } from '../catalog/import/import-format.js';
import { textOf } from '../catalog/import/import-parser.js';
import { CustomersService } from '../customers/customers.service.js';
import { SuppliersService } from '../purchasing/suppliers.service.js';
import { datedFileName, TransfersService } from '../transfers/transfers.service.js';

const SHOWN = 200;

const CUSTOMER_COLUMNS = {
  name: 'Name',
  phone: 'Phone',
  type: 'Type',
  address: 'Address',
  balance: 'Owes',
  creditLimit: 'Credit limit',
  creditDays: 'Credit days',
  note: 'Note',
} as const;

const SUPPLIER_COLUMNS = {
  name: 'Name',
  phone: 'Phone',
  address: 'Address',
  paymentDays: 'Payment days',
  balance: 'We owe',
  note: 'Note',
} as const;

type CustomerColumn = keyof typeof CUSTOMER_COLUMNS;
type SupplierColumn = keyof typeof SUPPLIER_COLUMNS;

interface Read<T> {
  people: Array<{ row: number; input: T; balance: string }>;
  issues: ImportIssue[];
}

/**
 * The paper books' customers and suppliers, with what each owes or is owed,
 * brought in from one spreadsheet each. Like every import, a sheet with any
 * problem saves nothing; one that is clean goes in as a single transaction.
 */
@Injectable()
export class OpeningBalancesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly customers: CustomersService,
    private readonly suppliers: SuppliersService,
    private readonly transfers: TransfersService,
  ) {}

  /** The empty sheet to fill in, with a page on how to fill it. */
  async template(
    actor: AuthUser,
    party: BalanceParty,
  ): Promise<{ file: Buffer; fileName: string }> {
    this.assertMay(actor, party);
    const columns = party === 'customers' ? CUSTOMER_COLUMNS : SUPPLIER_COLUMNS;
    const required = new Set(['name', party === 'customers' ? 'phone' : '']);
    const help =
      party === 'customers'
        ? [
            'One customer per row. Name and Phone are needed; the rest may be left empty.',
            'Phone: a Bangladeshi mobile number such as 01712345678. Type: Retail or Wholesale (empty means Retail).',
            'Owes: what they owe today from the khata, in taka. Credit limit and Credit days only if you use them.',
            '',
            'প্রতি row-এ একজন customer। Name আর Phone লাগবেই; বাকিগুলো ফাঁকা রাখা যায়।',
            'Phone: 01712345678-এর মতো মোবাইল নম্বর। Type: Retail বা Wholesale (ফাঁকা মানে Retail)।',
            'Owes: খাতা অনুযায়ী আজ তাঁর কাছে কত টাকা পাওনা। Credit limit আর Credit days শুধু ব্যবহার করলে।',
          ]
        : [
            'One supplier per row. Name is needed; the rest may be left empty.',
            'We owe: what is owed to them today from the khata, in taka. Payment days: days you get to pay a bill (empty means 0).',
            '',
            'প্রতি row-এ একজন supplier। Name লাগবেই; বাকিগুলো ফাঁকা রাখা যায়।',
            'We owe: খাতা অনুযায়ী আজ তাঁকে কত টাকা দিতে হবে। Payment days: bill পাওয়ার কত দিনের মধ্যে টাকা দেন (ফাঁকা মানে 0)।',
          ];
    const file = await sheetBuffer(
      party === 'customers' ? 'Customers' : 'Suppliers',
      Object.entries(columns).map(([key, title]) => ({
        title,
        width: key === 'name' || key === 'address' || key === 'note' ? 28 : 14,
        fillIn: required.has(key),
      })),
      [],
      [
        {
          sheet: 'How to fill',
          widths: [100],
          data: [
            [
              {
                value:
                  party === 'customers'
                    ? 'Customers and what they owe'
                    : 'Suppliers and what we owe',
                fontWeight: 'bold',
                fontSize: 14,
              },
            ],
            [],
            ...help.map((line) => (line ? [line] : [])),
          ],
        },
      ],
    );
    return { file, fileName: datedFileName(`${party}-opening-balances`) };
  }

  async preview(
    actor: AuthUser,
    party: BalanceParty,
    file: Buffer | undefined,
  ): Promise<BalanceSheetPreview> {
    this.assertMay(actor, party);
    if (party === 'suppliers') {
      return summary(await this.readSuppliers(file));
    }
    const read = await this.readCustomers(file);
    if (read.issues.length === 0) {
      this.assertMayRecord(actor, read);
    }
    return summary(read);
  }

  async enter(
    actor: AuthUser,
    party: BalanceParty,
    file: Buffer | undefined,
    fileName: string,
  ): Promise<BalanceSheetResult> {
    this.assertMay(actor, party);
    let read: Read<{ name: string }>;
    if (party === 'customers') {
      const customers = await this.readCustomers(file);
      assertClean(customers);
      this.assertMayRecord(actor, customers);
      await this.prisma.$transaction(
        async (tx) => {
          for (const person of customers.people) {
            await this.customers.insert(tx, actor, person.input);
          }
        },
        { timeout: 120_000 },
      );
      read = customers;
    } else {
      const suppliers = await this.readSuppliers(file);
      assertClean(suppliers);
      await this.prisma.$transaction(
        async (tx) => {
          for (const person of suppliers.people) {
            await this.suppliers.insert(tx, actor, person.input);
          }
        },
        { timeout: 120_000 },
      );
      read = suppliers;
    }
    await this.transfers.record({
      kind: party === 'customers' ? 'CUSTOMER_BALANCES' : 'SUPPLIER_BALANCES',
      fileName,
      rows: read.people.length,
      userId: actor.id,
      locationId: null,
    });
    return { created: read.people.length, total: totalOf(read).toFixed(2) };
  }

  /** Customers and suppliers belong to the whole business. */
  private assertMay(actor: AuthUser, party: BalanceParty): void {
    const permission =
      party === 'customers' ? PERMISSIONS.CUSTOMER_MANAGE : PERMISSIONS.PURCHASE_ORDER;
    if (!hasGlobalPermission(actor, permission)) {
      throw rejection(HttpStatus.FORBIDDEN, 'PERMISSION_DENIED', 'You do not have permission');
    }
  }

  /** The same rules as adding one customer: balances need credit.give, limits credit.limit. */
  private assertMayRecord(actor: AuthUser, read: Read<CreateCustomerInput>): void {
    for (const person of read.people) {
      this.customers.assertMayCreate(actor, person.input);
    }
  }

  private async readCustomers(file: Buffer | undefined): Promise<Read<CreateCustomerInput>> {
    const { body, cell, flag, issues } = await this.open<CustomerColumn>(file, CUSTOMER_COLUMNS, [
      'name',
      'phone',
    ]);
    const people: Read<CreateCustomerInput>['people'] = [];
    const firstRowOf = new Map<string, number>();

    body.forEach((cells, index) => {
      const row = index + 2;
      if (cells.every((value) => textOf(value) === '')) {
        return;
      }
      const before = issues.length;
      const name = cell(cells, 'name');
      if (!name) flag(row, 'name', 'REQUIRED');
      else if (name.length > 80) flag(row, 'name', 'TOO_LONG', name);

      const rawPhone = cell(cells, 'phone');
      const phone = rawPhone ? normalizeBdPhone(rawPhone) : null;
      if (!rawPhone) flag(row, 'phone', 'REQUIRED');
      else if (!phone) flag(row, 'phone', 'INVALID_PHONE', rawPhone);
      else if (firstRowOf.has(phone)) flag(row, 'phone', 'DUPLICATE_PHONE', rawPhone);
      else firstRowOf.set(phone, row);

      const type = cell(cells, 'type').toLowerCase();
      const kind =
        type === '' || type === 'retail' ? 'RETAIL' : type === 'wholesale' ? 'WHOLESALE' : null;
      if (!kind) flag(row, 'type', 'INVALID_TYPE', cell(cells, 'type'));

      const balance = this.amount(cells, cell, 'balance', row, flag) ?? '0';
      const creditLimit = this.amount(cells, cell, 'creditLimit', row, flag);
      const creditDays = this.days(cell(cells, 'creditDays'), row, 'creditDays', flag);
      const address = cell(cells, 'address');
      if (address.length > 200) flag(row, 'address', 'TOO_LONG', address);
      const note = cell(cells, 'note');
      if (note.length > 500) flag(row, 'note', 'TOO_LONG', note);

      if (issues.length === before && phone && kind) {
        people.push({
          row,
          balance,
          input: {
            name,
            phone,
            kind,
            address: address || null,
            note: note || null,
            openingBalance: balance,
            creditLimit: creditLimit ?? null,
            creditDays,
          },
        });
      }
    });
    this.assertSize(people.length);

    const taken = await this.customers.takenPhones(people.map((person) => person.input.phone));
    for (const person of people) {
      if (taken.has(person.input.phone)) {
        flag(person.row, 'phone', 'PHONE_TAKEN', person.input.phone);
      }
    }
    issues.sort((a, b) => a.row - b.row);
    return { people: people.filter((person) => !taken.has(person.input.phone)), issues };
  }

  private async readSuppliers(file: Buffer | undefined): Promise<Read<CreateSupplierInput>> {
    const { body, cell, flag, issues } = await this.open<SupplierColumn>(file, SUPPLIER_COLUMNS, [
      'name',
    ]);
    const people: Read<CreateSupplierInput>['people'] = [];
    body.forEach((cells, index) => {
      const row = index + 2;
      if (cells.every((value) => textOf(value) === '')) {
        return;
      }
      const before = issues.length;
      const name = cell(cells, 'name');
      if (!name) flag(row, 'name', 'REQUIRED');
      else if (name.length < 2) flag(row, 'name', 'TOO_SHORT', name);
      else if (name.length > 120) flag(row, 'name', 'TOO_LONG', name);
      const phone = cell(cells, 'phone');
      if (phone.length > 30) flag(row, 'phone', 'TOO_LONG', phone);
      const address = cell(cells, 'address');
      if (address.length > 300) flag(row, 'address', 'TOO_LONG', address);
      const note = cell(cells, 'note');
      if (note.length > 500) flag(row, 'note', 'TOO_LONG', note);
      const paymentDays = this.days(cell(cells, 'paymentDays'), row, 'paymentDays', flag) ?? 0;
      const balance = this.amount(cells, cell, 'balance', row, flag);
      if (issues.length === before) {
        people.push({
          row,
          balance: balance ?? '0',
          input: {
            name,
            phone: phone || null,
            address: address || null,
            note: note || null,
            paymentTermDays: paymentDays,
            openingBalance: balance && !new Prisma.Decimal(balance).isZero() ? balance : null,
          },
        });
      }
    });
    this.assertSize(people.length);
    issues.sort((a, b) => a.row - b.row);
    return { people, issues };
  }

  /** Reads the sheet and finds its columns by title. */
  private async open<C extends string>(
    file: Buffer | undefined,
    columns: Record<C, string>,
    required: C[],
  ) {
    const [titles = [], ...body] = await readSheetRows(file);
    const keys = Object.keys(columns) as C[];
    const at = new Map<C, number>();
    titles.forEach((value, index) => {
      const title = normalizeTitle(textOf(value));
      const key = keys.find((candidate) => normalizeTitle(columns[candidate]) === title);
      if (key && !at.has(key)) {
        at.set(key, index);
      }
    });
    const missing = required.filter((key) => !at.has(key));
    if (missing.length > 0) {
      throw rejection(
        HttpStatus.BAD_REQUEST,
        'IMPORT_MISSING_COLUMNS',
        `Row 1 needs ${missing.map((key) => columns[key]).join(' and ')}`,
      );
    }
    const issues: ImportIssue[] = [];
    const cell = (row: SheetCell[], key: C) => {
      const index = at.get(key);
      return index === undefined ? '' : textOf(row[index]).trim();
    };
    const flag = (row: number, key: C, issue: ImportIssue['issue'], value = '') =>
      issues.push({ row, column: columns[key], issue, value: value ? value.slice(0, 60) : null });
    return { body, cell, flag, issues };
  }

  private amount<C extends string>(
    cells: SheetCell[],
    cell: (row: SheetCell[], key: C) => string,
    key: C,
    row: number,
    flag: (row: number, key: C, issue: ImportIssue['issue'], value?: string) => void,
  ): string | null {
    const text = cell(cells, key);
    if (!text) {
      return null;
    }
    const amount = readAmount(text);
    if (amount === null) {
      flag(row, key, 'INVALID_AMOUNT', text);
    }
    return amount;
  }

  private days<C extends string>(
    text: string,
    row: number,
    key: C,
    flag: (row: number, key: C, issue: ImportIssue['issue'], value?: string) => void,
  ): number | null {
    if (!text) {
      return null;
    }
    const days = readCount(text);
    if (days === null || days > 365) {
      flag(row, key, 'INVALID_DAYS', text);
      return null;
    }
    return days;
  }

  private assertSize(rows: number): void {
    if (rows > MAX_BALANCE_ROWS) {
      throw rejection(
        HttpStatus.BAD_REQUEST,
        'IMPORT_TOO_MANY_ROWS',
        `A sheet may hold at most ${MAX_BALANCE_ROWS} rows`,
      );
    }
  }
}

const totalOf = (read: Read<unknown>) =>
  read.people.reduce((sum, person) => sum.plus(person.balance), new Prisma.Decimal(0));

function summary(read: Read<{ name: string; phone: string | null }>): BalanceSheetPreview {
  return {
    rows: read.people.length,
    withBalance: read.people.filter((person) => !new Prisma.Decimal(person.balance).isZero())
      .length,
    total: totalOf(read).toFixed(2),
    examples: read.people.slice(0, 20).map((person) => ({
      name: person.input.name,
      phone: person.input.phone,
      balance: person.balance,
    })),
    issues: read.issues.slice(0, SHOWN),
    issueCount: read.issues.length,
  };
}

/** A sheet with any problem enters nothing. */
function assertClean(read: Read<unknown>): void {
  if (read.issues.length > 0) {
    throw rejection(
      HttpStatus.UNPROCESSABLE_ENTITY,
      'IMPORT_HAS_ISSUES',
      `The sheet has ${read.issues.length} problems; nothing was entered`,
    );
  }
  if (read.people.length === 0) {
    throw rejection(HttpStatus.BAD_REQUEST, 'IMPORT_EMPTY', 'The sheet has no one in it');
  }
}
