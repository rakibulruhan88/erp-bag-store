import { getTranslations } from 'next-intl/server';
import { BrandMark } from '@/components/brand';
import { LanguageMenu } from '@/components/shell/language-menu';
import { ThemeMenu } from '@/components/shell/theme-menu';
import { getBranding } from '@/lib/branding';

/**
 * The frame of the screens outside the app shell: sign-in and its follow-ups.
 * One card in the middle of the page, the business's mark at its top, like the
 * Shopify admin's sign-in.
 */
export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const [t, branding] = await Promise.all([getTranslations('app'), getBranding()]);

  return (
    <div className="flex min-h-dvh flex-col bg-topbar pt-[env(safe-area-inset-top)] text-topbar-foreground">
      <header className="flex h-14 items-center justify-end px-2">
        <LanguageMenu tone="topbar" />
        <ThemeMenu tone="topbar" />
      </header>
      <main className="flex flex-1 flex-col md:items-center md:justify-center md:pb-24">
        <div className="flex items-center gap-3 px-5 pt-8 pb-7 md:w-full md:max-w-md md:px-1 md:pt-0">
          <BrandMark className="size-12 rounded-lg text-base" tone="topbar" />
          <span className="min-w-0 leading-tight">
            <span className="block truncate text-xl font-semibold">
              {branding.name || t('name')}
            </span>
            <span className="block text-topbar-foreground/75">{t('tagline')}</span>
          </span>
        </div>
        <div className="flex-1 rounded-t-2xl bg-surface px-5 pt-7 pb-10 text-foreground md:w-full md:max-w-md md:flex-none md:rounded-2xl md:p-8">
          {children}
        </div>
      </main>
    </div>
  );
}
