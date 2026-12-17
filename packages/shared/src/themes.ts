import { z } from 'zod';
import { LOCATION_MARK_COLORS, LOCATION_MARKS } from './location-marks.js';

/**
 * Colour themes. Every theme sets the same colour tokens the web app's
 * stylesheet reads (`--background`, `--accent`, `--topbar`, ...), once for
 * light and once for dark. A theme is built from a few chosen colours
 * (a recipe), then every pair that people read is measured with the WCAG 2.2
 * contrast formula and the ink is nudged until it passes. The same builder
 * turns an owner's brand colour into the Custom theme, so both meet the same
 * bar. Status colours (success, warning, danger) are not part of a theme:
 * they mean the same thing everywhere.
 */

export const THEME_NAMES = [
  'classic',
  'ocean',
  'forest',
  'sunrise',
  'rose',
  'royal',
  'leather',
  'minimal',
  'mint',
  'festival',
] as const;
export type PresetThemeName = (typeof THEME_NAMES)[number];
/** The ten presets, plus the business's own colour when the owner sets one. */
export type ThemeName = PresetThemeName | 'custom';
export const themeNameSchema = z.enum([...THEME_NAMES, 'custom']);
export const DEFAULT_THEME: PresetThemeName = 'classic';

export const COLOR_MODES = ['light', 'dark', 'system'] as const;
export type ColorMode = (typeof COLOR_MODES)[number];
export const colorModeSchema = z.enum(COLOR_MODES);

/** Text size as a percentage of today's: 80 to 150, in steps of 5. */
export const FONT_SCALE_MIN = 80;
export const FONT_SCALE_MAX = 150;
export const FONT_SCALE_STEP = 5;
export const DEFAULT_FONT_SCALE = 100;
export const fontScaleSchema = z
  .number()
  .int()
  .min(FONT_SCALE_MIN)
  .max(FONT_SCALE_MAX)
  .refine((value) => value % FONT_SCALE_STEP === 0, 'Use steps of 5');

export const THEME_TOKENS = [
  'background',
  'surface',
  'surface-muted',
  'surface-hover',
  'border',
  'border-strong',
  'foreground',
  'muted-foreground',
  'accent',
  'accent-hover',
  'accent-foreground',
  'focus',
  'link',
  'topbar',
  'topbar-hover',
  'topbar-foreground',
  'nav',
  'nav-hover',
  'nav-active',
  'neutral-subtle',
  'chart-1',
  'chart-previous',
  'chart-grid',
  'chart-axis',
] as const;
export type ThemeToken = (typeof THEME_TOKENS)[number];
export type ThemeColors = Record<ThemeToken, string>;
export type ThemeMode = 'light' | 'dark';

// Colour maths: sRGB, OKLCH (a lightness scale that matches the eye) and the
// WCAG relative-luminance contrast ratio.

type Rgb = readonly [number, number, number];
type Lch = readonly [number, number, number];

const mapRgb = (rgb: Rgb, f: (c: number) => number): Rgb => [f(rgb[0]), f(rgb[1]), f(rgb[2])];

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGamma = (c: number) => {
  const v = Math.max(0, Math.min(1, c));
  return v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
};

export const isHexColor = (value: string) => /^#[0-9a-f]{6}$/i.test(value);

const hexToRgb = (hex: string): Rgb => {
  const h = hex.replace('#', '');
  const part = (i: number) => Number.parseInt(h.slice(i, i + 2), 16) / 255;
  return [part(0), part(2), part(4)];
};

const rgbToHex = (rgb: Rgb) =>
  `#${rgb
    .map((c) =>
      Math.round(Math.max(0, Math.min(1, c)) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;

export function hexToOklch(hex: string): Lch {
  const [r, g, b] = mapRgb(hexToRgb(hex), toLinear);
  const cbrt = (v: number) => Math.sign(v) * Math.abs(v) ** (1 / 3);
  const l = cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const H = ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360;
  return [L, Math.hypot(A, B), H];
}

const oklchToLinear = (L: number, C: number, H: number): Rgb => {
  const A = C * Math.cos((H * Math.PI) / 180);
  const B = C * Math.sin((H * Math.PI) / 180);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
};

/** Hex for an OKLCH colour; chroma is reduced until it fits the screen's range. */
export function oklch(L: number, C: number, H: number): string {
  let chroma = C;
  while (chroma > 0) {
    const rgb = oklchToLinear(L, chroma, H);
    if (rgb.every((c) => c >= -0.0005 && c <= 1.0005)) {
      return rgbToHex(mapRgb(rgb, toGamma));
    }
    chroma -= 0.002;
  }
  return rgbToHex(mapRgb(oklchToLinear(L, 0, H), toGamma));
}

const luminance = (hex: string) => {
  const [r, g, b] = mapRgb(hexToRgb(hex), toLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** WCAG 2.2 contrast ratio, 1 to 21. */
export function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** `top` drawn over `bottom` at `alpha` opacity, as the screen shows it. */
export function overlay(top: string, bottom: string, alpha: number): string {
  const t = hexToRgb(top);
  const u = hexToRgb(bottom);
  const blend = (i: 0 | 1 | 2) => t[i] * alpha + u[i] * (1 - alpha);
  return rgbToHex([blend(0), blend(1), blend(2)]);
}

/** Moves `ink`'s lightness until it reaches `target` against every colour given. */
function nudge(ink: string, against: string[], target: number, darker: boolean): string {
  const [, C, H] = hexToOklch(ink);
  let L = hexToOklch(ink)[0];
  let colour = ink;
  for (let i = 0; i < 200; i += 1) {
    if (against.every((bg) => contrastRatio(colour, bg) >= target)) {
      return colour;
    }
    L = darker ? L - 0.005 : L + 0.005;
    if (L <= 0 || L >= 1) {
      break;
    }
    colour = oklch(L, C, H);
  }
  return colour;
}

// Recipes.

/** A few chosen colours, each as OKLCH (lightness 0 to 1, chroma, hue in degrees). */
export type ThemeRecipe = {
  /** Hue that tints the greys, and how strongly (0 for pure grey). */
  hue: number;
  tint: number;
  /** Black, white and grey only (Minimal). */
  plain?: boolean;
  light: { top: Lch; accent: Lch; link: Lch; chart: Lch };
  dark: { top: Lch; accent: Lch; link: Lch; chart: Lch };
};

/**
 * The house look: ink on neutral greys, with the petrol of waxed canvas in the
 * frame, the links and the charts. Also the defaults in globals.css.
 */
const CLASSIC: Record<ThemeMode, ThemeColors> = {
  light: {
    background: '#f3f3f0',
    surface: '#ffffff',
    'surface-muted': '#f8f8f6',
    'surface-hover': '#f4f4f1',
    border: '#e3e3de',
    'border-strong': '#87877f',
    foreground: '#1d1c19',
    'muted-foreground': '#5b5a54',
    accent: '#1f1e1b',
    'accent-hover': '#3b3934',
    'accent-foreground': '#ffffff',
    focus: '#0b6270',
    link: '#0b6270',
    topbar: '#10292d',
    'topbar-hover': '#1f3d42',
    'topbar-foreground': '#dfe9e9',
    nav: '#ebebe7',
    'nav-hover': '#f1f1ee',
    'nav-active': '#fbfbf9',
    'neutral-subtle': '#e7e7e2',
    'chart-1': '#0f7c8a',
    'chart-previous': '#bdbdb6',
    'chart-grid': '#ebebe7',
    'chart-axis': '#c6c6bf',
  },
  dark: {
    background: '#121312',
    surface: '#1b1c1b',
    'surface-muted': '#222322',
    'surface-hover': '#282927',
    border: '#313230',
    'border-strong': '#74756f',
    foreground: '#ecebe7',
    'muted-foreground': '#a9a8a1',
    accent: '#ecebe7',
    'accent-hover': '#ffffff',
    'accent-foreground': '#1a1a18',
    focus: '#6cc4cf',
    link: '#6cc4cf',
    topbar: '#0c1719',
    'topbar-hover': '#1b2b2e',
    'topbar-foreground': '#dde7e7',
    nav: '#181918',
    'nav-hover': '#222322',
    'nav-active': '#2a2b29',
    'neutral-subtle': '#313230',
    'chart-1': '#3fa5b3',
    'chart-previous': '#5d5e59',
    'chart-grid': '#2c2d2b',
    'chart-axis': '#474844',
  },
};

export const THEME_RECIPES: Record<Exclude<PresetThemeName, 'classic'>, ThemeRecipe> = {
  // Blue: trust and calm, for people who read figures all day.
  ocean: {
    hue: 240,
    tint: 0.012,
    light: {
      top: [0.33, 0.085, 245],
      accent: [0.47, 0.13, 245],
      link: [0.5, 0.14, 245],
      chart: [0.58, 0.14, 240],
    },
    dark: {
      top: [0.2, 0.045, 245],
      accent: [0.74, 0.12, 238],
      link: [0.78, 0.11, 238],
      chart: [0.7, 0.13, 238],
    },
  },
  // Green: money and steadiness, easy on the eyes over a long day.
  forest: {
    hue: 155,
    tint: 0.012,
    light: {
      top: [0.33, 0.06, 158],
      accent: [0.47, 0.11, 155],
      link: [0.47, 0.11, 155],
      chart: [0.58, 0.13, 155],
    },
    dark: {
      top: [0.2, 0.03, 158],
      accent: [0.76, 0.13, 155],
      link: [0.8, 0.12, 155],
      chart: [0.72, 0.14, 155],
    },
  },
  // Orange: energy for the sales floor. Kept amber so it is never the delete red.
  sunrise: {
    hue: 55,
    tint: 0.016,
    light: {
      top: [0.36, 0.09, 42],
      accent: [0.53, 0.12, 64],
      link: [0.52, 0.13, 55],
      chart: [0.65, 0.15, 60],
    },
    dark: {
      top: [0.2, 0.035, 45],
      accent: [0.78, 0.13, 60],
      link: [0.8, 0.12, 60],
      chart: [0.74, 0.14, 58],
    },
  },
  // Pink: warm and welcoming.
  rose: {
    hue: 355,
    tint: 0.014,
    light: {
      top: [0.34, 0.1, 355],
      accent: [0.5, 0.16, 355],
      link: [0.5, 0.16, 355],
      chart: [0.6, 0.17, 355],
    },
    dark: {
      top: [0.2, 0.04, 355],
      accent: [0.76, 0.12, 355],
      link: [0.8, 0.1, 355],
      chart: [0.72, 0.14, 355],
    },
  },
  // Violet: premium, a little grand.
  royal: {
    hue: 285,
    tint: 0.016,
    light: {
      top: [0.3, 0.11, 285],
      accent: [0.48, 0.2, 285],
      link: [0.48, 0.2, 285],
      chart: [0.58, 0.18, 285],
    },
    dark: {
      top: [0.19, 0.05, 285],
      accent: [0.75, 0.13, 288],
      link: [0.79, 0.11, 288],
      chart: [0.72, 0.14, 288],
    },
  },
  // Brown: leather and craft, the bag shop's own colour.
  leather: {
    hue: 60,
    tint: 0.014,
    light: {
      top: [0.3, 0.035, 55],
      accent: [0.46, 0.07, 64],
      link: [0.47, 0.08, 60],
      chart: [0.58, 0.1, 62],
    },
    dark: {
      top: [0.17, 0.015, 55],
      accent: [0.74, 0.08, 65],
      link: [0.79, 0.08, 65],
      chart: [0.7, 0.09, 65],
    },
  },
  // No colour at all: white, black and grey; links a faint ink blue so they stay links.
  minimal: {
    hue: 0,
    tint: 0,
    plain: true,
    light: { top: [1, 0, 0], accent: [0.18, 0, 0], link: [0.3, 0.04, 255], chart: [0.3, 0, 0] },
    dark: {
      top: [0.13, 0, 0],
      accent: [0.95, 0, 0],
      link: [0.85, 0.035, 255],
      chart: [0.85, 0, 0],
    },
  },
  // Teal: fresh and clean.
  mint: {
    hue: 185,
    tint: 0.012,
    light: {
      top: [0.36, 0.06, 188],
      accent: [0.5, 0.09, 185],
      link: [0.48, 0.09, 190],
      chart: [0.62, 0.11, 185],
    },
    dark: {
      top: [0.2, 0.03, 188],
      accent: [0.78, 0.11, 182],
      link: [0.82, 0.1, 182],
      chart: [0.74, 0.12, 182],
    },
  },
  // Many colours: purple bar, pink buttons, teal links, saffron charts.
  festival: {
    hue: 320,
    tint: 0.014,
    light: {
      top: [0.34, 0.14, 310],
      accent: [0.52, 0.19, 355],
      link: [0.46, 0.12, 210],
      chart: [0.62, 0.17, 30],
    },
    dark: {
      top: [0.2, 0.06, 310],
      accent: [0.75, 0.15, 355],
      link: [0.8, 0.1, 205],
      chart: [0.78, 0.14, 75],
    },
  },
};

function draft(recipe: ThemeRecipe, mode: ThemeMode): ThemeColors {
  const { hue: h, tint: t, plain = false } = recipe;
  const r = recipe[mode];
  const lift = (lch: Lch, by: number) => oklch(lch[0] + by, lch[1], lch[2]);
  const shared = {
    topbar: oklch(...r.top),
    accent: oklch(...r.accent),
    'accent-hover': lift(r.accent, mode === 'light' ? -0.06 : 0.06),
    link: oklch(...r.link),
    focus: oklch(...r.link),
    'chart-1': oklch(...r.chart),
  };
  const bar =
    plain && mode === 'light'
      ? { 'topbar-hover': oklch(0.95, 0, 0), 'topbar-foreground': oklch(0.2, 0, 0) }
      : {
          'topbar-hover': lift(r.top, 0.07),
          'topbar-foreground': oklch(0.93, Math.min(0.03, r.top[1] * 0.25), r.top[2]),
        };
  if (mode === 'light') {
    return {
      ...shared,
      ...bar,
      background: oklch(plain ? 1 : 0.962, t, h),
      surface: '#ffffff',
      'surface-muted': oklch(plain ? 0.975 : 0.978, t * 0.7, h),
      'surface-hover': oklch(0.985, t * 0.5, h),
      border: oklch(0.91, t * 1.2, h),
      'border-strong': oklch(0.62, t * 1.5, h),
      foreground: oklch(plain ? 0.2 : 0.29, t * 2.2, h),
      'muted-foreground': oklch(0.47, t * 2, h),
      nav: oklch(plain ? 1 : 0.935, t * 1.3, h),
      'nav-hover': oklch(plain ? 0.962 : 0.955, t, h),
      'nav-active': oklch(plain ? 0.94 : 0.985, plain ? 0 : t * 0.6, h),
      'neutral-subtle': oklch(0.91, t * 1.2, h),
      'chart-previous': oklch(0.78, t, h),
      'chart-grid': oklch(0.935, t, h),
      'chart-axis': oklch(0.82, t, h),
      'accent-foreground': '#ffffff',
    };
  }
  const background = oklch(plain ? 0.13 : 0.17, t * 1.4, h);
  return {
    ...shared,
    ...bar,
    background,
    surface: oklch(plain ? 0.18 : 0.215, t * 1.6, h),
    'surface-muted': oklch(plain ? 0.21 : 0.245, t * 1.6, h),
    'surface-hover': oklch(plain ? 0.23 : 0.26, t * 1.6, h),
    border: oklch(plain ? 0.29 : 0.31, t * 1.6, h),
    'border-strong': oklch(0.52, t * 1.6, h),
    foreground: oklch(0.92, t * 1.2, h),
    'muted-foreground': oklch(0.74, t * 1.6, h),
    nav: oklch(plain ? 0.13 : 0.195, t * 1.6, h),
    'nav-hover': oklch(plain ? 0.2 : 0.235, t * 1.6, h),
    'nav-active': oklch(plain ? 0.25 : 0.275, t * 1.8, h),
    'neutral-subtle': oklch(0.31, t * 1.6, h),
    'chart-previous': oklch(0.48, t, h),
    'chart-grid': oklch(0.28, t, h),
    'chart-axis': oklch(0.38, t, h),
    'accent-foreground': plain ? '#0b0b0b' : background,
  };
}

/** The pairs people read, and how far apart they must be (WCAG 2.2). */
export const THEME_CHECKS: ReadonlyArray<{
  ink: ThemeToken;
  on: ThemeToken[];
  min: number;
  what: string;
}> = [
  {
    ink: 'foreground',
    on: ['background', 'surface', 'surface-muted', 'nav', 'nav-active', 'nav-hover'],
    min: 7,
    what: 'text',
  },
  {
    ink: 'muted-foreground',
    on: ['background', 'surface', 'surface-muted', 'nav'],
    min: 4.5,
    what: 'muted text',
  },
  { ink: 'link', on: ['surface', 'background', 'surface-muted'], min: 4.5, what: 'link' },
  { ink: 'accent-foreground', on: ['accent', 'accent-hover'], min: 4.5, what: 'button text' },
  { ink: 'topbar-foreground', on: ['topbar', 'topbar-hover'], min: 4.5, what: 'top bar text' },
  { ink: 'border-strong', on: ['surface'], min: 3, what: 'field border' },
  { ink: 'focus', on: ['surface', 'background'], min: 3, what: 'focus ring' },
  { ink: 'chart-1', on: ['surface'], min: 3, what: 'chart line' },
];

/** The search box in the top bar draws its hint at 70% opacity. */
const searchHint = (c: ThemeColors) => overlay(c['topbar-foreground'], c['topbar-hover'], 0.7);

/** Nudges whatever fails until every pair in `THEME_CHECKS` passes. */
function settle(c: ThemeColors, mode: ThemeMode, lightBar: boolean): ThemeColors {
  const out = { ...c };
  for (const { ink, on, min } of THEME_CHECKS) {
    if (on.every((bg) => contrastRatio(out[ink], out[bg]) >= min)) {
      continue;
    }
    if (ink === 'accent-foreground') {
      // Keep the button text colour; move the button itself.
      out.accent = nudge(out.accent, [out['accent-foreground']], min, mode === 'light');
      out['accent-hover'] = nudge(
        out['accent-hover'],
        [out['accent-foreground']],
        min,
        mode === 'light',
      );
    } else if (ink === 'topbar-foreground') {
      out.topbar = nudge(out.topbar, [out[ink]], min, !lightBar);
      out['topbar-hover'] = nudge(out['topbar-hover'], [out[ink]], min, !lightBar);
    } else {
      out[ink] = nudge(
        out[ink],
        on.map((bg) => out[bg]),
        min,
        mode === 'light',
      );
      if (ink === 'link') {
        out.focus = out.link;
      }
    }
  }
  const hintOk = () => contrastRatio(searchHint(out), out['topbar-hover']) >= 4.5;
  if (!hintOk()) {
    let [L] = hexToOklch(out['topbar-hover']);
    const [, C, H] = hexToOklch(out['topbar-hover']);
    while (!hintOk() && L > 0 && L < 1) {
      L = lightBar ? L + 0.005 : L - 0.005;
      out['topbar-hover'] = oklch(L, C, H);
    }
    const [tl, tc, th] = hexToOklch(out.topbar);
    if (!lightBar && tl > L - 0.05) {
      out.topbar = oklch(L - 0.05, tc, th);
    }
  }
  return out;
}

/** Builds a theme from a recipe, every pair checked and settled. */
export function buildTheme(recipe: ThemeRecipe): Record<ThemeMode, ThemeColors> {
  return {
    light: settle(draft(recipe, 'light'), 'light', Boolean(recipe.plain)),
    dark: settle(draft(recipe, 'dark'), 'dark', false),
  };
}

/** Every preset, built once. Classic is written by hand, not built from a recipe. */
const built = (name: Exclude<PresetThemeName, 'classic'>) => buildTheme(THEME_RECIPES[name]);

export const PRESET_THEMES: Record<PresetThemeName, Record<ThemeMode, ThemeColors>> = {
  classic: CLASSIC,
  ocean: built('ocean'),
  forest: built('forest'),
  sunrise: built('sunrise'),
  rose: built('rose'),
  royal: built('royal'),
  leather: built('leather'),
  minimal: built('minimal'),
  mint: built('mint'),
  festival: built('festival'),
};

/** The delete button's red, which no theme's main button may look like. */
export const DELETE_RED: Record<ThemeMode, string> = { light: '#c5280c', dark: '#d8392a' };

/**
 * The Custom theme, built from the business's own colour: the top bar and
 * tinted greys take its hue, the button and link its hue and strength, each
 * at the lightness that reads well in light and in dark. A colour close to
 * the delete button's red has its button and link turned just far enough
 * away (at least 25°) that nobody takes a Save for a Delete; the top bar keeps the
 * true colour. Every pair is then settled like any preset.
 */
export function customRecipe(brandColor: string): ThemeRecipe {
  const [, brandChroma, hue] = hexToOklch(brandColor);
  const chroma = Math.max(brandChroma, 0.02);
  const grey = brandChroma < 0.03;
  const actionHue = (mode: ThemeMode) => {
    const red = hexToOklch(DELETE_RED[mode])[2];
    const gap = ((hue - red + 540) % 360) - 180;
    if (grey || Math.abs(gap) >= 25) {
      return hue;
    }
    // 32°, not 25°: fitting the colour to the screen moves its hue a little.
    return (red + (gap >= 0 ? 32 : -32) + 360) % 360;
  };
  const light = actionHue('light');
  const dark = actionHue('dark');
  return {
    hue,
    tint: grey ? 0 : 0.012,
    light: {
      top: [0.32, Math.min(chroma, 0.1), hue],
      accent: [0.48, Math.min(chroma, 0.2), light],
      link: [0.48, Math.min(chroma, 0.2), light],
      chart: [0.6, Math.min(chroma, 0.17), light],
    },
    dark: {
      top: [0.19, Math.min(chroma * 0.4, 0.05), hue],
      accent: [0.76, Math.min(chroma, 0.13), dark],
      link: [0.8, Math.min(chroma, 0.11), dark],
      chart: [0.72, Math.min(chroma, 0.14), dark],
    },
  };
}

/** The Custom theme's colours for a business colour. */
export function customTheme(brandColor: string): Record<ThemeMode, ThemeColors> {
  return buildTheme(customRecipe(brandColor));
}

/** How each pair of a theme measures: the weakest background for each check. */
export function themeContrast(c: ThemeColors) {
  const rows = THEME_CHECKS.map(({ ink, on, min, what }) => {
    const ratio = Math.min(...on.map((bg) => contrastRatio(c[ink], c[bg])));
    return { what, ratio, min, ok: ratio >= min };
  });
  const hint = contrastRatio(searchHint(c), c['topbar-hover']);
  rows.push({ what: 'top bar search hint', ratio: hint, min: 4.5, ok: hint >= 4.5 });
  return rows;
}

/** Hue distance, in degrees, between a colour and the delete red. */
export function hueGapFromDelete(colour: string, mode: ThemeMode): number {
  const d = Math.abs(hexToOklch(colour)[2] - hexToOklch(DELETE_RED[mode])[2]) % 360;
  return Math.min(d, 360 - d);
}

/** CSS custom properties for one theme and mode, one per line. */
export function themeDeclarations(c: ThemeColors): string {
  return THEME_TOKENS.map((token) => `  --${token}: ${c[token]};`).join('\n');
}

/**
 * The stylesheet rules for one theme: `[data-theme]` on <html> picks the
 * theme, the `dark` class picks its dark half.
 */
export function themeRules(name: string, theme: Record<ThemeMode, ThemeColors>): string {
  return [
    `[data-theme='${name}'] {`,
    themeDeclarations(theme.light),
    '}',
    `[data-theme='${name}'].dark {`,
    themeDeclarations(theme.dark),
    '}',
  ].join('\n');
}

/**
 * Every preset, as written to apps/web/src/app/themes.css. Classic is also
 * the page default in globals.css; its rule here lets a part of the page
 * (a theme's sample card) show Classic inside a page in another theme.
 */
export function presetThemeCss(): string {
  const header = [
    '/* Generated by `pnpm --filter @bag-erp/web themes:css` from',
    '   packages/shared/src/themes.ts. Do not edit by hand: change the recipe there. */',
  ].join('\n');
  const rules = THEME_NAMES.map((name) => themeRules(name, PRESET_THEMES[name]));
  return `${header}\n\n${rules.join('\n\n')}\n\n${locationMarkRules()}\n`;
}

/** The location dots' colours, the same in every theme: light, then dark. */
function locationMarkRules(): string {
  const block = (selector: string, mode: ThemeMode) =>
    [
      `${selector} {`,
      ...LOCATION_MARKS.map((mark) => `  --mark-${mark}: ${LOCATION_MARK_COLORS[mark][mode]};`),
      '}',
    ].join('\n');
  return [block(':root', 'light'), block('.dark', 'dark')].join('\n\n');
}
