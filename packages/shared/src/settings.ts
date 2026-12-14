import { z } from 'zod';

/**
 * The business's own details: printed on labels, receipts and invoices.
 * Kept as data, never in code, so the same software can serve another
 * business later.
 */
export const businessProfileSchema = z.object({
  /** The name customers know the shop by. Empty until the owner sets it. */
  name: z.string().trim().max(60),
  phone: z.string().trim().max(30),
  address: z.string().trim().max(200),
});
export type BusinessProfile = z.infer<typeof businessProfileSchema>;

export const EMPTY_BUSINESS_PROFILE: BusinessProfile = { name: '', phone: '', address: '' };

/**
 * How strictly work is checked. Most stock and money corrections need a
 * second person (`CANNOT_DECIDE_OWN`). While one owner runs the office alone,
 * nobody else can approve their own corrections, so the owner may; each such
 * decision is marked in the audit log. Switch it off once a second manager
 * joins.
 */
export const controlSettingsSchema = z.object({
  ownerSelfApproval: z.boolean(),
});
export type ControlSettings = z.infer<typeof controlSettingsSchema>;

export const DEFAULT_CONTROL_SETTINGS: ControlSettings = { ownerSelfApproval: true };
