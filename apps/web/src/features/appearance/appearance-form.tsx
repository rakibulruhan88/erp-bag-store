'use client';

import {
  COLOR_MODES,
  DEFAULT_FONT_SCALE,
  FONT_SCALE_MAX,
  FONT_SCALE_MIN,
  FONT_SCALE_STEP,
  resolveAppearance,
  shopToday,
  THEME_NAMES,
  type BusinessAppearance,
  type ColorMode,
  type ThemeName,
  type UserAppearance,
} from '@bag-erp/shared';
import { Lock, Monitor, Moon, PartyPopper, Sun, type LucideIcon } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useFormatter, useTranslations } from 'next-intl';
import { useTheme } from 'next-themes';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormError } from '@/components/ui/form-error';
import { SaveBar } from '@/features/catalog/editor/save-bar';
import { errorKeyOf } from '@/lib/api-error';
import { rootFontSize } from '@/lib/appearance';
import { browserApi } from '@/lib/browser-api';
import { cn } from '@/lib/cn';
import { useLeaveGuard } from '@/lib/use-leave-guard';
import { ThemeChoice } from './theme-choice';
import { ThemeSample } from './theme-sample';

const MODE_ICONS: Record<ColorMode, LucideIcon> = { light: Sun, dark: Moon, system: Monitor };

/** Whether the device asks for dark, read the way React wants outside state. */
function useDeviceDark(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia('(prefers-color-scheme: dark)');
      query.addEventListener('change', onChange);
      return () => query.removeEventListener('change', onChange);
    },
    () => window.matchMedia('(prefers-color-scheme: dark)').matches,
    () => false,
  );
}

/** Shows a look on the page now, without saving it. */
function showOnPage(theme: ThemeName, dark: boolean, fontScale: number) {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.classList.toggle('dark', dark);
  root.classList.toggle('light', !dark);
  root.style.colorScheme = dark ? 'dark' : 'light';
  root.style.fontSize = rootFontSize(fontScale) ?? '';
}

/**
 * A person's own theme, light or dark, and text size. Every change shows on
 * the whole page at once; nothing is kept until Save, and Discard (or leaving
 * the page) puts the saved look back.
 */
export function AppearanceForm({
  initial,
  business,
}: {
  initial: UserAppearance;
  business: BusinessAppearance;
}) {
  const t = useTranslations();
  const format = useFormatter();
  const router = useRouter();
  const { setTheme } = useTheme();
  const deviceDark = useDeviceDark();
  const [saved, setSaved] = useState(initial);
  const [form, setForm] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const dirty = JSON.stringify(form) !== JSON.stringify(saved);
  const leaveGuard = useLeaveGuard(dirty);

  const today = shopToday();
  const seen = resolveAppearance(form, business, today);
  const kept = resolveAppearance(saved, business, today);
  const darkFor = (mode: ColorMode) => mode === 'dark' || (mode === 'system' && deviceDark);
  const previewDark = darkFor(seen.colorMode);
  const keptDark = darkFor(kept.colorMode);
  // The Custom theme is offered once the owner has set the business colour.
  const choices: ThemeName[] = business.brandColor ? [...THEME_NAMES, 'custom'] : [...THEME_NAMES];
  const businessTheme =
    seen.festivalActive && business.festival ? business.festival.theme : business.defaultTheme;
  const themeName = (theme: ThemeName) => t(`appearance.themes.${theme}.name`);

  // Show the form's look on the page; put the saved one back when it changes
  // or the page is left.
  useEffect(() => {
    showOnPage(seen.theme, previewDark, seen.fontScale);
    return () => showOnPage(kept.theme, keptDark, kept.fontScale);
  }, [seen.theme, previewDark, seen.fontScale, kept.theme, keptDark, kept.fontScale]);

  const set = <K extends keyof UserAppearance>(key: K, value: UserAppearance[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  async function save() {
    setSaving(true);
    setFailure(null);
    try {
      const { data, error } = await browserApi.PATCH('/api/v1/auth/preferences', {
        body: form,
      });
      if (data) {
        setSaved(data.appearance);
        setForm(data.appearance);
        // next-themes keeps the light/dark choice for the next page it draws.
        setTheme(resolveAppearance(data.appearance, business, today).colorMode);
        router.refresh();
      } else {
        setFailure(t(`errors.${errorKeyOf(error)}`));
      }
    } catch {
      setFailure(t('errors.UNEXPECTED'));
    }
    setSaving(false);
  }

  const fontScale = form.fontScale ?? DEFAULT_FONT_SCALE;

  return (
    <div className="max-w-4xl space-y-4">
      {leaveGuard}
      {dirty ? (
        <SaveBar
          message={t('appearance.unsaved')}
          saving={saving}
          onDiscard={() => setForm(saved)}
          onSave={() => void save()}
        />
      ) : null}
      {failure ? <FormError>{failure}</FormError> : null}

      <Card className="space-y-3 p-4">
        <div>
          <h2 className="text-sm font-semibold">{t('appearance.themeTitle')}</h2>
          <p className="text-muted-foreground">{t('appearance.themeHint')}</p>
        </div>

        {business.lockTheme ? (
          <div className="flex items-start gap-3 rounded-md bg-surface-muted p-3">
            <div className="w-36 shrink-0">
              <ThemeSample theme={seen.theme} dark={previewDark} />
            </div>
            <p className="flex items-start gap-2">
              <Lock className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
              {t('appearance.lockedNote', { theme: themeName(seen.theme) })}
            </p>
          </div>
        ) : (
          <>
            {seen.festivalActive && business.festival ? (
              <p className="flex items-start gap-2 rounded-md bg-surface-muted px-3 py-2">
                <PartyPopper className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                {t('appearance.festivalNote', {
                  theme: themeName(business.festival.theme),
                  date: format.dateTime(new Date(`${business.festival.until}T00:00:00+06:00`), {
                    dateStyle: 'medium',
                  }),
                })}
              </p>
            ) : null}
            <fieldset>
              <legend className="sr-only">{t('appearance.themeTitle')}</legend>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                <ThemeChoice
                  name="theme"
                  checked={form.theme === null}
                  onChoose={() => set('theme', null)}
                  label={t('appearance.businessDefault')}
                  note={t('appearance.businessDefaultNote', { theme: themeName(businessTheme) })}
                >
                  <ThemeSample theme={businessTheme} dark={previewDark} />
                </ThemeChoice>
                {choices.map((theme) => (
                  <ThemeChoice
                    key={theme}
                    name="theme"
                    checked={form.theme === theme}
                    onChoose={() => set('theme', theme)}
                    label={themeName(theme)}
                    note={t(`appearance.themes.${theme}.note`)}
                  >
                    <ThemeSample theme={theme} dark={previewDark} />
                  </ThemeChoice>
                ))}
              </div>
            </fieldset>
          </>
        )}
      </Card>

      <Card className="space-y-3 p-4">
        <div>
          <h2 className="text-sm font-semibold">{t('appearance.modeTitle')}</h2>
          <p className="text-muted-foreground">{t('appearance.modeHint')}</p>
        </div>
        <fieldset>
          <legend className="sr-only">{t('appearance.modeTitle')}</legend>
          <div className="flex flex-wrap gap-2">
            {COLOR_MODES.map((mode) => {
              const Icon = MODE_ICONS[mode];
              return (
                <label
                  key={mode}
                  className={cn(
                    'flex h-11 cursor-pointer md:h-9 items-center gap-2 rounded-md border px-3 text-control font-medium',
                    'transition-colors duration-150 ease-standard',
                    'has-checked:border-foreground has-checked:bg-surface-muted',
                    'border-border hover:bg-surface-hover',
                    'has-focus-visible:outline-2 has-focus-visible:outline-offset-1 has-focus-visible:outline-focus',
                  )}
                >
                  <input
                    type="radio"
                    name="colorMode"
                    className="sr-only"
                    checked={seen.colorMode === mode}
                    onChange={() => set('colorMode', mode)}
                  />
                  <Icon className="size-4 text-muted-foreground" aria-hidden />
                  {t(`appearance.modes.${mode}`)}
                </label>
              );
            })}
          </div>
        </fieldset>
      </Card>

      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold">{t('appearance.sizeTitle')}</h2>
            <p className="text-muted-foreground">{t('appearance.sizeHint')}</p>
          </div>
          <Button
            variant="ghost"
            onClick={() => set('fontScale', null)}
            disabled={fontScale === DEFAULT_FONT_SCALE}
          >
            {t('appearance.sizeReset')}
          </Button>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-muted-foreground">{t('appearance.smaller')}</span>
          <input
            type="range"
            min={FONT_SCALE_MIN}
            max={FONT_SCALE_MAX}
            step={FONT_SCALE_STEP}
            value={fontScale}
            onChange={(event) => {
              const value = event.target.valueAsNumber;
              // 100% is the default: kept as "not chosen".
              set('fontScale', value === DEFAULT_FONT_SCALE ? null : value);
            }}
            aria-label={t('appearance.sizeTitle')}
            aria-valuetext={format.number(fontScale / 100, { style: 'percent' })}
            className="h-1.5 flex-1 cursor-pointer accent-accent"
          />
          <span className="text-xs text-muted-foreground">{t('appearance.larger')}</span>
          <output className="w-12 text-right font-semibold tabular-nums">
            {format.number(fontScale / 100, { style: 'percent' })}
          </output>
        </div>
        <p className="rounded-md bg-surface-muted px-3 py-2">{t('appearance.sizeSample')}</p>
      </Card>
    </div>
  );
}
