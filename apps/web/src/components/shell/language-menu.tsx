'use client';

import { LOCALES, type Locale } from '@bag-erp/shared';
import { Languages } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useTransition } from 'react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuChoice,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { setLocale } from '@/i18n/actions';
import { LOCALE_NAMES } from '@/i18n/config';
import { browserApi } from '@/lib/browser-api';

/**
 * `signedIn` also saves the choice on the user's profile, so the language
 * follows them to the next computer they sign in on.
 */
export function LanguageMenu({
  signedIn = false,
  tone = 'ghost',
}: {
  signedIn?: boolean;
  tone?: 'ghost' | 'topbar';
}) {
  const t = useTranslations('shell');
  const current = useLocale();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function choose(locale: Locale) {
    if (locale === current) {
      return;
    }
    startTransition(async () => {
      await setLocale(locale);
      if (signedIn) {
        await browserApi.PATCH('/api/v1/auth/preferences', { body: { locale } });
      }
      router.refresh();
    });
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant={tone} size="md" disabled={pending} aria-label={t('language')}>
          <Languages aria-hidden />
          {LOCALE_NAMES[current]}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuLabel>{t('language')}</DropdownMenuLabel>
        {LOCALES.map((locale) => (
          <DropdownMenuChoice
            key={locale}
            lang={locale}
            selected={locale === current}
            onSelect={() => choose(locale)}
          >
            {LOCALE_NAMES[locale]}
          </DropdownMenuChoice>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
