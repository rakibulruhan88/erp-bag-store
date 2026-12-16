import { describe, expect, it } from 'vitest';
import {
  browserBarColors,
  DEFAULT_PAGE_APPEARANCE,
  formatAppearanceCookie,
  readAppearanceCookie,
  rootFontSize,
} from './appearance';

describe('appearance cookie', () => {
  it('reads back what it wrote', () => {
    const look = { theme: 'ocean', colorMode: 'dark', fontScale: 110 } as const;
    expect(formatAppearanceCookie(look)).toBe('ocean.dark.110');
    expect(readAppearanceCookie('ocean.dark.110')).toEqual(look);
  });

  it.each([
    ['nothing', undefined],
    ['an empty value', ''],
    ['an unknown theme', 'neon.dark.100'],
    ['an unknown mode', 'ocean.sepia.100'],
    ['a size off the scale', 'ocean.dark.300'],
    ['a size between steps', 'ocean.dark.102'],
    ['a size that is not a number', 'ocean.dark.big'],
    ['too few parts', 'ocean.dark'],
  ])('reads %s as the default look', (_what, value) => {
    expect(readAppearanceCookie(value)).toEqual(DEFAULT_PAGE_APPEARANCE);
  });
});

describe('rootFontSize', () => {
  it('leaves 100% alone and gives a percentage otherwise', () => {
    expect(rootFontSize(100)).toBeUndefined();
    expect(rootFontSize(125)).toBe('125%');
    expect(rootFontSize(80)).toBe('80%');
  });
});

describe('browserBarColors', () => {
  it("takes the theme's top bar, and Classic's for Custom", () => {
    expect(browserBarColors('classic')).toEqual({ light: '#1a1a1a', dark: '#0a0a0a' });
    expect(browserBarColors('custom')).toEqual(browserBarColors('classic'));
    expect(browserBarColors('ocean').light).not.toBe('#1a1a1a');
  });
});
