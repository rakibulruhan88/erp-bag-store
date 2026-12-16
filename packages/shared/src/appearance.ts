import { z } from 'zod';
import {
  colorModeSchema,
  DEFAULT_FONT_SCALE,
  DEFAULT_THEME,
  fontScaleSchema,
  isHexColor,
  themeNameSchema,
  type ColorMode,
  type ThemeName,
} from './themes.js';

/**
 * How the screen looks for one person: their colour theme, light or dark,
 * and text size. Each person may choose their own; what they leave unset
 * comes from the business's defaults, which the owner sets. The owner can
 * also lock the colour theme for everyone and switch a festival theme on
 * until a date. Light/dark and text size always stay personal: they are
 * about the person's eyes and room, not the business's look.
 */

/** A person's own choices; `null` means "use the business default". */
export const userAppearanceSchema = z.object({
  theme: themeNameSchema.nullable(),
  colorMode: colorModeSchema.nullable(),
  fontScale: fontScaleSchema.nullable(),
});
export type UserAppearance = z.infer<typeof userAppearanceSchema>;

export const NO_USER_APPEARANCE: UserAppearance = { theme: null, colorMode: null, fontScale: null };

const hexColor = z.string().trim().toLowerCase().refine(isHexColor, 'Use a colour like #1f7a4d');

/** The business's look, set by the owner (`settings.manage`). */
export const businessAppearanceSchema = z
  .object({
    defaultTheme: themeNameSchema,
    defaultMode: colorModeSchema,
    /** Everyone sees the business's theme; personal theme choices are set aside. */
    lockTheme: z.boolean(),
    /** A theme for everyone until the end of `until` (the shop's calendar), then it ends by itself. */
    festival: z.object({ theme: themeNameSchema, until: z.iso.date() }).nullable(),
    /** The business's own colour, from which the Custom theme is built. */
    brandColor: hexColor.nullable(),
  })
  .superRefine((value, ctx) => {
    const usesCustom = value.defaultTheme === 'custom' || value.festival?.theme === 'custom';
    if (usesCustom && value.brandColor === null) {
      ctx.addIssue({
        code: 'custom',
        path: ['brandColor'],
        message: 'The Custom theme needs the business colour',
      });
    }
  });
export type BusinessAppearance = z.infer<typeof businessAppearanceSchema>;

export const DEFAULT_BUSINESS_APPEARANCE: BusinessAppearance = {
  defaultTheme: DEFAULT_THEME,
  defaultMode: 'system',
  lockTheme: false,
  festival: null,
  brandColor: null,
};

export const resolvedAppearanceSchema = z.object({
  theme: themeNameSchema,
  colorMode: colorModeSchema,
  fontScale: fontScaleSchema,
  /** The owner has locked the theme: the screen says so instead of offering a choice. */
  themeLocked: z.boolean(),
  /** A festival theme is on today. */
  festivalActive: z.boolean(),
});
export type ResolvedAppearance = z.infer<typeof resolvedAppearanceSchema>;

/**
 * What one person sees today (`today` as YYYY-MM-DD in the shop's calendar).
 *
 * - Locked: the festival theme while it runs, else the business default.
 * - Not locked: the person's own theme, else the festival theme while it
 *   runs, else the business default.
 * - Light/dark and text size: the person's own, else the business default
 *   (text size: 100%).
 * - A Custom theme with no business colour falls back to Classic.
 */
export function resolveAppearance(
  user: UserAppearance,
  business: BusinessAppearance,
  today: string,
): ResolvedAppearance {
  const festivalActive = business.festival !== null && today <= business.festival.until;
  const businessTheme =
    festivalActive && business.festival ? business.festival.theme : business.defaultTheme;
  const chosen: ThemeName = business.lockTheme ? businessTheme : (user.theme ?? businessTheme);
  const theme: ThemeName =
    chosen === 'custom' && business.brandColor === null ? DEFAULT_THEME : chosen;
  const colorMode: ColorMode = user.colorMode ?? business.defaultMode;
  return {
    theme,
    colorMode,
    fontScale: user.fontScale ?? DEFAULT_FONT_SCALE,
    themeLocked: business.lockTheme,
    festivalActive,
  };
}
