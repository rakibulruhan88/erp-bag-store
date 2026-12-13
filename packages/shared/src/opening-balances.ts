import { z } from 'zod';
import { importIssueSchema } from './catalog-import.js';

/** Rows one opening-balances sheet may hold. */
export const MAX_BALANCE_ROWS = 5000;

/** Whose old balances a sheet brings in: what customers owe, or what is owed to suppliers. */
export const BALANCE_PARTIES = ['customers', 'suppliers'] as const;
export type BalanceParty = (typeof BALANCE_PARTIES)[number];

export const balanceSheetPreviewSchema = z.object({
  /** People the sheet would add. */
  rows: z.number().int(),
  /** Of them, how many carry a balance. */
  withBalance: z.number().int(),
  /** All the balances added up. */
  total: z.string(),
  examples: z.array(
    z.object({
      name: z.string(),
      phone: z.string().nullable(),
      balance: z.string(),
    }),
  ),
  issues: z.array(importIssueSchema),
  issueCount: z.number().int(),
});
export type BalanceSheetPreview = z.infer<typeof balanceSheetPreviewSchema>;

export const balanceSheetResultSchema = z.object({
  created: z.number().int(),
  total: z.string(),
});
export type BalanceSheetResult = z.infer<typeof balanceSheetResultSchema>;
