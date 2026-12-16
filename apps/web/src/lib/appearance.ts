import {
  colorModeSchema,
  DEFAULT_FONT_SCALE,
  DEFAULT_THEME,
  fontScaleSchema,
  PRESET_THEMES,
  themeNameSchema,
  type ColorMode,
  type ResolvedAppearance,
  type ThemeName,
} from '@bag-erp/shared';

/**
 * The look a person last had, kept in a cookie so the server draws the next
 * page in it at once (no flash of the default colours). The account is the
 * source of truth: the app shell compares and rewrites the cookie when the
 * account or the business's settings say otherwise.
 */
export const APPEARANCE_COOKIE = 'appearance';

export type PageAppearance = Pick<ResolvedAppearance, 'theme' | 'colorMode' | 'fontScale'>;

export const DEFAULT_PAGE_APPEARANCE: PageAppearance = {
  theme: DEFAULT_THEME,
  colorMode: 'system',
  fontScale: DEFAULT_FONT_SCALE,
};

/** "ocean.dark.110" */
export function formatAppearanceCookie(look: PageAppearance): string {
  return `${look.theme}.${look.colorMode}.${look.fontScale}`;
}

/** Anything that is not three known parts reads as the default look. */
export function readAppearanceCookie(value: string | undefined): PageAppearance {
  const [theme, colorMode, fontScale] = (value ?? '').split('.');
  const parsed = {
    theme: themeNameSchema.safeParse(theme),
    colorMode: colorModeSchema.safeParse(colorMode),
    fontScale: fontScaleSchema.safeParse(Number(fontScale)),
  };
  if (!parsed.theme.success || !parsed.colorMode.success || !parsed.fontScale.success) {
    return DEFAULT_PAGE_APPEARANCE;
  }
  return {
    theme: parsed.theme.data,
    colorMode: parsed.colorMode.data,
    fontScale: parsed.fontScale.data,
  };
}

/** The value for <html style="font-size">, or nothing at 100%. */
export function rootFontSize(fontScale: number): string | undefined {
  return fontScale === DEFAULT_FONT_SCALE ? undefined : `${fontScale}%`;
}

/** The browser's own bar (phones) takes the colour of the theme's top bar. */
export function browserBarColors(theme: ThemeName): Record<Exclude<ColorMode, 'system'>, string> {
  // The Custom theme is built from the business colour on the page; its bar
  // colour is not known here, so the browser bar keeps Classic's.
  const preset = theme === 'custom' ? PRESET_THEMES.classic : PRESET_THEMES[theme];
  return { light: preset.light.topbar, dark: preset.dark.topbar };
}
