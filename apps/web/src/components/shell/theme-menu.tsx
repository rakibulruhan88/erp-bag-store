'use client';

import { Monitor, Moon, Sun } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useTheme } from 'next-themes';
import { Button } from '@/components/ui/button';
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

export function ThemeMenu({ tone = 'ghost' }: { tone?: 'ghost' | 'topbar' }) {
  const t = useTranslations('shell');
  const { theme, setTheme } = useTheme();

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
            onSelect={() => setTheme(value)}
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
