import { describe, expect, it } from 'vitest';
import {
  businessAppearanceSchema,
  DEFAULT_BUSINESS_APPEARANCE,
  NO_USER_APPEARANCE,
  resolveAppearance,
  type BusinessAppearance,
  type UserAppearance,
} from './appearance.js';

const TODAY = '2026-12-15';
const business = (change: Partial<BusinessAppearance> = {}): BusinessAppearance => ({
  ...DEFAULT_BUSINESS_APPEARANCE,
  ...change,
});
const user = (change: Partial<UserAppearance> = {}): UserAppearance => ({
  ...NO_USER_APPEARANCE,
  ...change,
});

describe('resolveAppearance', () => {
  it('gives Classic, the system mode and 100% to someone who chose nothing', () => {
    expect(resolveAppearance(user(), business(), TODAY)).toEqual({
      theme: 'classic',
      colorMode: 'system',
      fontScale: 100,
      themeLocked: false,
      festivalActive: false,
    });
  });

  it("uses the business default, and a person's own choice over it", () => {
    expect(resolveAppearance(user(), business({ defaultTheme: 'ocean' }), TODAY).theme).toBe(
      'ocean',
    );
    expect(
      resolveAppearance(user({ theme: 'rose' }), business({ defaultTheme: 'ocean' }), TODAY).theme,
    ).toBe('rose');
  });

  it("keeps everyone on the business's theme while it is locked", () => {
    const locked = business({ defaultTheme: 'forest', lockTheme: true });
    const seen = resolveAppearance(user({ theme: 'rose' }), locked, TODAY);
    expect(seen.theme).toBe('forest');
    expect(seen.themeLocked).toBe(true);
  });

  it('keeps light/dark and text size personal even when the theme is locked', () => {
    const locked = business({ lockTheme: true, defaultMode: 'light' });
    const seen = resolveAppearance(user({ colorMode: 'dark', fontScale: 125 }), locked, TODAY);
    expect(seen.colorMode).toBe('dark');
    expect(seen.fontScale).toBe(125);
    expect(resolveAppearance(user(), locked, TODAY).colorMode).toBe('light');
  });

  it('shows the festival theme through its last day, then stops by itself', () => {
    const eid = business({ festival: { theme: 'festival', until: TODAY } });
    expect(resolveAppearance(user(), eid, TODAY)).toMatchObject({
      theme: 'festival',
      festivalActive: true,
    });
    expect(resolveAppearance(user(), eid, '2026-12-16')).toMatchObject({
      theme: 'classic',
      festivalActive: false,
    });
  });

  it("lets a person's own theme win over a festival, unless the theme is locked", () => {
    const eid = { festival: { theme: 'festival' as const, until: TODAY } };
    expect(resolveAppearance(user({ theme: 'mint' }), business(eid), TODAY).theme).toBe('mint');
    expect(
      resolveAppearance(user({ theme: 'mint' }), business({ ...eid, lockTheme: true }), TODAY)
        .theme,
    ).toBe('festival');
  });

  it('falls back to Classic when Custom is chosen but the business has no colour', () => {
    expect(resolveAppearance(user({ theme: 'custom' }), business(), TODAY).theme).toBe('classic');
    expect(
      resolveAppearance(user({ theme: 'custom' }), business({ brandColor: '#1f7a4d' }), TODAY)
        .theme,
    ).toBe('custom');
  });
});

describe('businessAppearanceSchema', () => {
  it('accepts the defaults', () => {
    expect(businessAppearanceSchema.safeParse(DEFAULT_BUSINESS_APPEARANCE).success).toBe(true);
  });

  it('refuses the Custom theme without the business colour', () => {
    expect(businessAppearanceSchema.safeParse(business({ defaultTheme: 'custom' })).success).toBe(
      false,
    );
    expect(
      businessAppearanceSchema.safeParse(business({ festival: { theme: 'custom', until: TODAY } }))
        .success,
    ).toBe(false);
  });

  it('reads a colour in any case, and refuses one that is not a colour', () => {
    const parsed = businessAppearanceSchema.parse(business({ brandColor: ' #1F7A4D ' }));
    expect(parsed.brandColor).toBe('#1f7a4d');
    expect(businessAppearanceSchema.safeParse(business({ brandColor: 'green' })).success).toBe(
      false,
    );
  });

  it('refuses an unknown theme and a date that is not a date', () => {
    expect(
      businessAppearanceSchema.safeParse({ ...DEFAULT_BUSINESS_APPEARANCE, defaultTheme: 'neon' })
        .success,
    ).toBe(false);
    expect(
      businessAppearanceSchema.safeParse(
        business({ festival: { theme: 'rose', until: '15/12/2026' } }),
      ).success,
    ).toBe(false);
  });
});
