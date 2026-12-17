import '@fontsource-variable/anek-latin';
import '@fontsource-variable/anek-bangla';
import './globals.css';
// After globals.css: a theme's rules must win over the Classic defaults.
import './themes.css';

import { brandIconUrl, brandLogoUrl } from '@bag-erp/shared';
import type { Metadata, Viewport } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getTranslations } from 'next-intl/server';
import { cookies } from 'next/headers';
import { BrandProvider } from '@/components/brand';
import { Providers } from '@/components/providers';
import {
  APPEARANCE_COOKIE,
  browserBarColors,
  readAppearanceCookie,
  rootFontSize,
} from '@/lib/appearance';
import { getBranding } from '@/lib/branding';

/** The look remembered from the last page, so this one is drawn in it at once. */
async function rememberedLook() {
  const cookieStore = await cookies();
  return readAppearanceCookie(cookieStore.get(APPEARANCE_COOKIE)?.value);
}

export async function generateMetadata(): Promise<Metadata> {
  const [t, branding] = await Promise.all([getTranslations('app'), getBranding()]);
  const name = branding.name || t('name');
  // The square icon; else the logo; else the plain default in public/.
  const icon = branding.iconId
    ? brandIconUrl(branding.iconId)
    : branding.logoId
      ? brandLogoUrl(branding.logoId)
      : '/default-icon.svg';
  return {
    title: { default: name, template: `%s · ${name}` },
    description: t('tagline'),
    icons: { icon, apple: icon },
    // An internal business tool must never appear in a search engine.
    robots: { index: false, follow: false },
  };
}

export async function generateViewport(): Promise<Viewport> {
  const bar = browserBarColors((await rememberedLook()).theme);
  return {
    // Under the phone's notch and home bar; the frame pads itself clear of them.
    viewportFit: 'cover',
    themeColor: [
      { media: '(prefers-color-scheme: light)', color: bar.light },
      { media: '(prefers-color-scheme: dark)', color: bar.dark },
    ],
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [locale, look, branding] = await Promise.all([
    getLocale(),
    rememberedLook(),
    getBranding(),
  ]);
  const fontSize = rootFontSize(look.fontScale);

  return (
    // next-themes sets the light/dark class on <html> before hydration; the
    // colour theme and text size come from the remembered look.
    <html
      lang={locale}
      data-theme={look.theme}
      style={fontSize ? { fontSize } : undefined}
      suppressHydrationWarning
    >
      <body>
        <NextIntlClientProvider>
          <BrandProvider branding={branding}>
            <Providers colorMode={look.colorMode}>{children}</Providers>
          </BrandProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
