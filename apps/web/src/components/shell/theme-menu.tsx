'use client';

import { Monitor, Moon, Sun } from 'lucide-react';
import type { ColorMode } from '@bag-erp/shared';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useTheme } from 'next-themes';
import { Button } from '@/components/ui/button';
import { browserApi } from '@/lib/browser-api';
import {
  DropdownMenu,
  DropdownMenuChoice,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

const THEMES = [
  { value: 'light', labelKey: 'themeLight', icon: Sun },
  { value: 'dark', labelKey: 'themeDark', icon: Moon },
  { value: 'system', labelKey: 'themeSystem', icon: Monitor },
] as const;

/**
 * Light, dark or Auto. Signed in (`saveToAccount`), the choice is also kept
 * on the account, so it follows the person to any computer; on the sign-in
 * page it is only remembered by this browser.
 */
export function ThemeMenu({
  tone = 'ghost',
  saveToAccount = false,
}: {
  tone?: 'ghost' | 'topbar';
  saveToAccount?: boolean;
}) {
  const t = useTranslations('shell');
  const router = useRouter();
  const { theme, setTheme } = useTheme();

  async function choose(colorMode: ColorMode) {
    // Change the page at once; saving follows.
    setTheme(colorMode);
    if (!saveToAccount) {
      return;
    }
    const { error } = await browserApi.PATCH('/api/v1/auth/preferences', {
      body: { colorMode },
    });
    // Refreshing re-reads the account, which also updates the remembered look.
    if (!error) {
      router.refresh();
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant={tone} size="icon" aria-label={t('theme')}>
          {/* Both icons are rendered and CSS picks one, so the server and the
              browser agree on the markup whatever the stored theme is. */}
          <Sun className="dark:hidden" aria-hidden />
          <Moon className="hidden dark:block" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuLabel>{t('theme')}</DropdownMenuLabel>
        {THEMES.map(({ value, labelKey, icon: Icon }) => (
          <DropdownMenuChoice
            key={value}
            selected={theme === value}
            onSelect={() => void choose(value)}
          >
            <span className="flex items-center gap-2">
              <Icon className="size-4 text-muted-foreground" aria-hidden />
              {t(labelKey)}
            </span>
          </DropdownMenuChoice>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
