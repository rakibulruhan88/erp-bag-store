import type { Sale } from '@bag-erp/shared';

/**
 * Whether the paper shows the customer's account: when they owed something
 * before, or this bill put something on credit. A customer who owes nothing
 * and paid in full gets a plain receipt.
 */
export function showsDue(due: Sale['customerDue']): due is NonNullable<Sale['customerDue']> {
  return due !== null && (Number(due.before) > 0 || Number(due.thisBill) > 0);
}
