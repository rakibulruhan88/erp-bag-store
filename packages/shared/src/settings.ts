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
