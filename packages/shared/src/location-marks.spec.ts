import { describe, expect, it } from 'vitest';
import { LOCATION_MARK_COLORS, LOCATION_MARKS } from './location-marks.js';
import { contrastRatio, PRESET_THEMES, THEME_NAMES } from './themes.js';

describe('location mark colours', () => {
  it.each(LOCATION_MARKS)('%s stands out on every theme, light and dark', (mark) => {
    for (const name of THEME_NAMES) {
      for (const mode of ['light', 'dark'] as const) {
        const theme = PRESET_THEMES[name][mode];
        for (const ground of ['surface', 'background', 'surface-muted', 'nav'] as const) {
          expect(
            contrastRatio(LOCATION_MARK_COLORS[mark][mode], theme[ground]),
            `${mark} on ${name} ${mode} ${ground}`,
          ).toBeGreaterThanOrEqual(3);
        }
      }
    }
  });
});
