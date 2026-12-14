import { z } from 'zod';

const id = z.uuid();
const person = z.object({ id, fullName: z.string() });
const place = z.object({ id, code: z.string(), name: z.string() });

/** Minutes a request waits for a decision, and an approval stays usable. */
export const APPROVAL_MINUTES = 15;

export const APPROVAL_KINDS = ['SALE', 'RETURN'] as const;
export type ApprovalKind = (typeof APPROVAL_KINDS)[number];

export const APPROVAL_STATUSES = ['PENDING', 'APPROVED', 'DECLINED', 'CANCELLED', 'USED'] as const;
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

/** What a request asks to be allowed. */
export const APPROVAL_NEEDS = ['DISCOUNT', 'BELOW_FLOOR', 'CREDIT_OVER_LIMIT', 'LATE_RETURN'] as const;
export type ApprovalNeed = (typeof APPROVAL_NEEDS)[number];

/** What the approver sees, worked out by the server from the cart or return. */
export const approvalSummarySchema = z.object({
  needs: z.array(z.enum(APPROVAL_NEEDS)),
  lines: z.array(
    z.object({
      name: z.string(),
      quantity: z.number().int(),
      /** Price of one, before the seller's discount (sales only). */
      unitPrice: z.string().nullable(),
    }),
  ),
  customer: z.object({ code: z.string(), name: z.string() }).nullable(),
  /** Sales: before discounts, the seller's discount, the total, put on credit. */
  gross: z.string().nullable(),
  /** After any promotion: what the seller's discount is measured against. */
  afterPromo: z.string().nullable(),
  discount: z.string().nullable(),
  total: z.string().nullable(),
  credit: z.string().nullable(),
  /** The customer's credit limit and what they owe now, when it matters. */
  creditLimit: z.string().nullable(),
  owed: z.string().nullable(),
  /** Returns: the sale, how old it is, and why. */
  saleNumber: z.string().nullable(),
  saleAgeDays: z.number().int().nullable(),
  reason: z.string().nullable(),
});
export type ApprovalSummary = z.infer<typeof approvalSummarySchema>;

export const approvalRequestSchema = z.object({
  id,
  kind: z.enum(APPROVAL_KINDS),
  /** `EXPIRED` when it was not decided, or not used, in time. */
  status: z.enum([...APPROVAL_STATUSES, 'EXPIRED']),
  location: place,
  requestedBy: person.nullable(),
  summary: approvalSummarySchema,
  decidedBy: person.nullable(),
  decidedAt: z.iso.datetime().nullable(),
  note: z.string().nullable(),
  createdAt: z.iso.datetime(),
  /** Until when it waits for a decision, or, once approved, may be used. */
  expiresAt: z.iso.datetime(),
});
export type ApprovalRequest = z.infer<typeof approvalRequestSchema>;

export const approvalRequestListSchema = z.object({ items: z.array(approvalRequestSchema) });
export type ApprovalRequestList = z.infer<typeof approvalRequestListSchema>;

export const decideApprovalSchema = z.object({
  approve: z.boolean(),
  note: z.string().trim().max(300).nullable(),
});
export type DecideApprovalInput = z.infer<typeof decideApprovalSchema>;
