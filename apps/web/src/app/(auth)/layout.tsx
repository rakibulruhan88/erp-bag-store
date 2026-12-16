import { getTranslations } from 'next-intl/server';
import { BrandMark } from '@/components/brand';
import { LanguageMenu } from '@/components/shell/language-menu';
import { ThemeMenu } from '@/components/shell/theme-menu';
import { Card } from '@/components/ui/card';
import { getBranding } from '@/lib/branding';

/**
 * The frame of the screens outside the app shell: sign-in and its follow-ups.
 * One card in the middle of the page, the business's mark at its top, like the
 * Shopify admin's sign-in.
 */
export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const [t, branding] = await Promise.all([getTranslations('app'), getBranding()]);

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex h-14 items-center justify-end gap-1 px-3">
        <LanguageMenu />
        <ThemeMenu />
      </header>
      <main className="flex flex-1 items-center justify-center px-4 pb-20">
        <div className="w-full max-w-md animate-enter">
          <Card className="p-6 sm:p-8">
            <div className="mb-8 flex items-center gap-2.5">
              <BrandMark className="size-8" />
              <span className="min-w-0 leading-tight">
                <span className="block truncate text-sm font-semibold">
                  {branding.name || t('name')}
                </span>
                <span className="block text-xs text-muted-foreground">{t('tagline')}</span>
              </span>
            </div>
            {children}
          </Card>
        </div>
      </main>
    </div>
  );
}
