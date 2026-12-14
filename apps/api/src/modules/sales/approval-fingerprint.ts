import { createHash } from 'node:crypto';
import type { CreateSaleInput, CreateSaleReturnInput } from '@bag-erp/shared';
import { Prisma } from '../../generated/prisma/client.js';

const amount = (value: string | null | undefined) =>
  value === null || value === undefined || value === ''
    ? null
    : new Prisma.Decimal(value).toFixed(2);
const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

/**
 * What an approved sale request covers: the store, the customer, every line
 * with its discount and any typed price, the bill discount, and what goes on
 * credit. Any change to these needs a new approval; how the rest is paid
 * does not.
 */
export function saleFingerprint(input: CreateSaleInput): string {
  const credit = input.payments
    .filter((payment) => payment.method === 'CREDIT')
    .reduce((sum, payment) => sum.plus(payment.amount), new Prisma.Decimal(0));
  return digest([
    input.locationId,
    input.customerId ?? null,
    input.lines.map((line) => [
      line.variantId,
      line.quantity,
      amount(line.discount),
      amount(line.unitPrice),
    ]),
    amount(input.billDiscount),
    credit.toFixed(2),
  ]);
}

/** What an approved return request covers: the sale, the store, the pieces, the reason. */
export function returnFingerprint(input: CreateSaleReturnInput): string {
  return digest([
    input.saleId,
    input.locationId,
    [...input.lines]
      .sort((a, b) => a.saleLineId.localeCompare(b.saleLineId))
      .map((line) => [line.saleLineId, line.quantity]),
    input.reason ?? null,
  ]);
}
