import { readFileSync } from 'node:fs';
import { presetThemeCss } from '@bag-erp/shared';
import { describe, expect, it } from 'vitest';

describe('themes.css', () => {
  it('matches the theme recipes (run `pnpm --filter @bag-erp/web themes:css` after changing one)', () => {
    const file = readFileSync(new URL('../app/themes.css', import.meta.url), 'utf8');
    expect(file).toBe(presetThemeCss());
  });
});
