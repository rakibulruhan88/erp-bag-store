import { z } from 'zod';
import { mediaFileSchema } from './media.js';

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

/** With a place: its own phone and address replace the business's, when it has them. */
export const businessProfileQuerySchema = z.object({ locationId: z.uuid().optional() });
export type BusinessProfileQuery = z.infer<typeof businessProfileQuerySchema>;

export const EMPTY_BUSINESS_PROFILE: BusinessProfile = { name: '', phone: '', address: '' };

/**
 * The business's own pictures, chosen from the media library: the logo (top
 * bar, sign-in page, receipts and invoices) and the square icon (browser tab,
 * phone home screen). Without them the software shows the business's
 * initials and a plain default icon.
 */
export const brandingSchema = z.object({
  logoId: z.uuid().nullable(),
  iconId: z.uuid().nullable(),
});
export type Branding = z.infer<typeof brandingSchema>;

export const DEFAULT_BRANDING: Branding = { logoId: null, iconId: null };

/** The branding with its pictures, for the settings page. */
export const brandingViewSchema = z.object({
  logo: mediaFileSchema.nullable(),
  icon: mediaFileSchema.nullable(),
});
export type BrandingView = z.infer<typeof brandingViewSchema>;

/**
 * What anyone may see before signing in: the name and which pictures to
 * show. The ids also make the picture addresses change when a picture does,
 * so a browser never keeps showing an old one.
 */
export const publicBrandingSchema = z.object({
  name: z.string(),
  logoId: z.uuid().nullable(),
  iconId: z.uuid().nullable(),
});
export type PublicBranding = z.infer<typeof publicBrandingSchema>;

/** The public addresses of the pictures; the id makes a new picture a new address. */
export const brandLogoUrl = (logoId: string) => `/api/v1/branding/logo?v=${logoId}`;
export const brandIconUrl = (iconId: string) => `/api/v1/branding/icon?v=${iconId}`;

/** Up to two letters for the mark shown when there is no logo. */
export function brandInitials(name: string): string {
  const words = name.trim().split(/\s+/u).filter(Boolean);
  const letters = words.length > 1 ? [words[0], words[1]] : [words[0] ?? ''];
  return letters
    .map((word) => Array.from(word ?? '')[0] ?? '')
    .join('')
    .toLocaleUpperCase();
}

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
