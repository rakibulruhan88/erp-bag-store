import { describe, expect, it } from 'vitest';
import {
  buildTheme,
  customTheme,
  contrastRatio,
  DEFAULT_FONT_SCALE,
  fontScaleSchema,
  hexToOklch,
  hueGapFromDelete,
  oklch,
  PRESET_THEMES,
  THEME_NAMES,
  THEME_TOKENS,
  themeContrast,
  type ThemeMode,
} from './themes.js';

const MODES: ThemeMode[] = ['light', 'dark'];

describe('colour maths', () => {
  it('measures contrast the WCAG way', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#ffffff', '#ffffff')).toBeCloseTo(1, 5);
    // A pair every contrast checker agrees on.
    expect(contrastRatio('#767676', '#ffffff')).toBeCloseTo(4.54, 2);
  });

  it('turns a colour into OKLCH and back without drifting', () => {
    for (const hex of ['#005bd3', '#303030', '#f1f1f1', '#c5280c']) {
      const [L, C, H] = hexToOklch(hex);
      expect(oklch(L, C, H)).toBe(hex);
    }
  });
});

describe('preset themes', () => {
  it('has all ten, each with every token in light and dark', () => {
    expect(Object.keys(PRESET_THEMES).sort()).toEqual([...THEME_NAMES].sort());
    for (const name of THEME_NAMES) {
      for (const mode of MODES) {
        for (const token of THEME_TOKENS) {
          expect(PRESET_THEMES[name][mode][token], `${name} ${mode} ${token}`).toMatch(
            /^#[0-9a-f]{6}$/,
          );
        }
      }
    }
  });

  it.each(THEME_NAMES.flatMap((name) => MODES.map((mode) => [name, mode] as const)))(
    '%s %s passes every contrast check',
    (name, mode) => {
      const failing = themeContrast(PRESET_THEMES[name][mode]).filter((row) => !row.ok);
      expect(failing).toEqual([]);
    },
  );

  it('never makes the main button look like the delete button', () => {
    for (const name of THEME_NAMES) {
      for (const mode of MODES) {
        const accent = PRESET_THEMES[name][mode].accent;
        const colourful = hexToOklch(accent)[1] > 0.06;
        if (colourful) {
          expect(hueGapFromDelete(accent, mode), `${name} ${mode}`).toBeGreaterThanOrEqual(25);
        }
      }
    }
  });

  it('keeps Classic exactly as the app looked before themes', () => {
    expect(PRESET_THEMES.classic.light.accent).toBe('#1f1e1b');
    expect(PRESET_THEMES.classic.light.topbar).toBe('#10292d');
    expect(PRESET_THEMES.classic.dark.background).toBe('#121312');
  });

  it('settles a recipe that starts out too faint', () => {
    const faint = buildTheme({
      hue: 200,
      tint: 0.01,
      light: {
        top: [0.6, 0.05, 200],
        accent: [0.8, 0.1, 200],
        link: [0.8, 0.1, 200],
        chart: [0.9, 0.1, 200],
      },
      dark: {
        top: [0.2, 0.03, 200],
        accent: [0.3, 0.1, 200],
        link: [0.3, 0.1, 200],
        chart: [0.3, 0.1, 200],
      },
    });
    for (const mode of MODES) {
      expect(themeContrast(faint[mode]).filter((row) => !row.ok)).toEqual([]);
    }
  });
});

describe('font scale', () => {
  it('takes 80 to 150 in steps of 5', () => {
    expect(fontScaleSchema.safeParse(DEFAULT_FONT_SCALE).success).toBe(true);
    expect(fontScaleSchema.safeParse(80).success).toBe(true);
    expect(fontScaleSchema.safeParse(150).success).toBe(true);
    expect(fontScaleSchema.safeParse(75).success).toBe(false);
    expect(fontScaleSchema.safeParse(155).success).toBe(false);
    expect(fontScaleSchema.safeParse(102).success).toBe(false);
  });
});

describe('the Custom theme', () => {
  const colours = [
    '#1f7a4d', // green
    '#0b5ed7', // blue
    '#e11d48', // red, close to delete
    '#c5280c', // the delete red itself
    '#f59e0b', // bright amber
    '#facc15', // yellow
    '#111111', // near black
    '#f5f5f5', // near white
    '#808080', // grey
    '#7c3aed', // violet
    '#06b6d4', // cyan
  ];

  it.each(colours)('%s passes every contrast check, light and dark', (brand) => {
    const theme = customTheme(brand);
    for (const mode of MODES) {
      expect(
        themeContrast(theme[mode]).filter((row) => !row.ok),
        `${brand} ${mode}`,
      ).toEqual([]);
    }
  });

  it.each(colours)('%s never makes the main button look like delete', (brand) => {
    const theme = customTheme(brand);
    for (const mode of MODES) {
      if (hexToOklch(theme[mode].accent)[1] > 0.06) {
        expect(
          hueGapFromDelete(theme[mode].accent, mode),
          `${brand} ${mode}`,
        ).toBeGreaterThanOrEqual(25);
      }
    }
  });

  it('keeps the business colour on the top bar', () => {
    const [, , brandHue] = hexToOklch('#1f7a4d');
    const [, , barHue] = hexToOklch(customTheme('#1f7a4d').light.topbar);
    expect(Math.abs(barHue - brandHue)).toBeLessThan(10);
  });
});
