'use client';

import {
  addDays,
  COLOR_MODES,
  isHexColor,
  shopToday,
  THEME_NAMES,
  type BusinessAppearance,
  type ColorMode,
  type ThemeName,
} from '@bag-erp/shared';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useId, useState, type FormEvent } from 'react';
import { CustomThemeStyle } from '@/components/custom-theme-style';
import { Button } from '@/components/ui/button';
import { FormError } from '@/components/ui/form-error';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { ThemeChoice } from '@/features/appearance/theme-choice';
import { ThemeSample } from '@/features/appearance/theme-sample';
import { errorKeyOf, type ErrorKey } from '@/lib/api-error';
import { browserApi } from '@/lib/browser-api';
import { useLeaveGuard } from '@/lib/use-leave-guard';

const modeOf = (value: string): ColorMode => COLOR_MODES.find((mode) => mode === value) ?? 'system';
const ALL_THEMES: ThemeName[] = [...THEME_NAMES, 'custom'];
const themeOf = (value: string): ThemeName =>
  ALL_THEMES.find((theme) => theme === value) ?? 'festival';

/** "#1F7A4D", "1f7a4d" and " #1f7a4d " all read as "#1f7a4d"; anything else as nothing. */
const readHex = (text: string): string | null => {
  const value = text.trim().toLowerCase();
  const withHash = value.startsWith('#') ? value : `#${value}`;
  return isHexColor(withHash) ? withHash : null;
};

/**
 * The business's look: the theme and light/dark everyone starts with, a lock
 * that keeps everyone on that theme, and a festival theme that switches off
 * by itself after its last day. Each person can still change light/dark and
 * text size for themselves.
 */
export function AppearanceSettingsForm({ settings }: { settings: BusinessAppearance }) {
  const t = useTranslations();
  const router = useRouter();
  const lockId = useId();
  const festivalId = useId();
  const [saved, setSaved] = useState(settings);
  const [form, setForm] = useState(settings);
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [failure, setFailure] = useState<
    ErrorKey | 'festivalPast' | 'colourUnreadable' | 'customNeedsColour' | null
  >(null);
  const [colourText, setColourText] = useState(settings.brandColor ?? '');
  const dirty = JSON.stringify(form) !== JSON.stringify(saved);
  const leaveGuard = useLeaveGuard(dirty);
  const today = shopToday();
  const themeName = (theme: ThemeName) => t(`appearance.themes.${theme}.name`);
  // The Custom theme can be chosen once there is a business colour to build it from.
  const themes: ThemeName[] = form.brandColor ? ALL_THEMES : [...THEME_NAMES];

  const typeColour = (text: string) => {
    setColourText(text);
    const hex = readHex(text);
    if (hex || text.trim() === '') {
      change({ brandColor: hex });
    }
  };

  const change = (next: Partial<BusinessAppearance>) => {
    setForm((current) => ({ ...current, ...next }));
    setState('idle');
  };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (form.festival && form.festival.until < today) {
      setFailure('festivalPast');
      return;
    }
    if (colourText.trim() !== '' && !readHex(colourText)) {
      setFailure('colourUnreadable');
      return;
    }
    const usesCustom = form.defaultTheme === 'custom' || form.festival?.theme === 'custom';
    if (usesCustom && !form.brandColor) {
      setFailure('customNeedsColour');
      return;
    }
    setState('saving');
    setFailure(null);
    try {
      const { data, error } = await browserApi.PUT('/api/v1/settings/appearance', { body: form });
      if (data) {
        setSaved(data);
        setForm(data);
        setState('saved');
        router.refresh();
        return;
      }
      setFailure(errorKeyOf(error));
    } catch {
      setFailure('UNEXPECTED');
    }
    setState('idle');
  }

  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      {leaveGuard}
      {failure ? (
        <FormError>
          {failure === 'festivalPast' ||
          failure === 'colourUnreadable' ||
          failure === 'customNeedsColour'
            ? t(`settings.appearance.${failure}`)
            : t(`errors.${failure}`)}
        </FormError>
      ) : null}

      {/* The Custom theme's sample follows the colour as it is typed. */}
      <CustomThemeStyle brandColor={form.brandColor} />

      <fieldset className="space-y-2">
        <legend className="mb-2 font-medium">{t('settings.appearance.defaultTheme')}</legend>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {themes.map((theme) => (
            <ThemeChoice
              key={theme}
              name="defaultTheme"
              checked={form.defaultTheme === theme}
              onChoose={() => change({ defaultTheme: theme })}
              label={themeName(theme)}
              note={t(`appearance.themes.${theme}.note`)}
            >
              <ThemeSample theme={theme} dark={false} />
            </ThemeChoice>
          ))}
        </div>
      </fieldset>

      <div className="space-y-1">
        <label htmlFor="brand-colour" className="block font-medium">
          {t('settings.appearance.brandColour')}
        </label>
        <div className="flex items-center gap-2">
          <input
            type="color"
            aria-label={t('settings.appearance.brandColourPick')}
            value={form.brandColor ?? '#808080'}
            onChange={(event) => typeColour(event.target.value)}
            className="size-11 cursor-pointer md:size-9 rounded-md border border-border-strong bg-surface p-0.5"
          />
          <Input
            id="brand-colour"
            value={colourText}
            onChange={(event) => typeColour(event.target.value)}
            placeholder="#1f7a4d"
            maxLength={7}
            autoComplete="off"
            spellCheck={false}
            lang="en"
            className="w-28 tabular-nums"
          />
          {form.brandColor ? (
            <Button
              variant="ghost"
              onClick={() => {
                setColourText('');
                change({ brandColor: null });
              }}
            >
              {t('settings.appearance.brandColourRemove')}
            </Button>
          ) : null}
        </div>
        <p className="text-muted-foreground">{t('settings.appearance.brandColourHint')}</p>
      </div>

      <label className="block max-w-xs space-y-1">
        <span className="block font-medium">{t('settings.appearance.defaultMode')}</span>
        <Select
          value={form.defaultMode}
          onChange={(event) => change({ defaultMode: modeOf(event.target.value) })}
        >
          {COLOR_MODES.map((mode) => (
            <option key={mode} value={mode}>
              {t(`appearance.modes.${mode}`)}
            </option>
          ))}
        </Select>
        <span className="block text-muted-foreground">
          {t('settings.appearance.defaultModeHint')}
        </span>
      </label>

      <div className="flex items-start justify-between gap-4 border-t border-border pt-4">
        <label htmlFor={lockId} className="space-y-1">
          <span className="block font-medium">{t('settings.appearance.lock')}</span>
          <span className="block text-muted-foreground">{t('settings.appearance.lockHint')}</span>
        </label>
        <Switch
          id={lockId}
          checked={form.lockTheme}
          onCheckedChange={(lockTheme) => change({ lockTheme })}
          className="mt-0.5"
        />
      </div>

      <div className="space-y-3 border-t border-border pt-4">
        <div className="flex items-start justify-between gap-4">
          <label htmlFor={festivalId} className="space-y-1">
            <span className="block font-medium">{t('settings.appearance.festival')}</span>
            <span className="block text-muted-foreground">
              {t('settings.appearance.festivalHint')}
            </span>
          </label>
          <Switch
            id={festivalId}
            checked={form.festival !== null}
            onCheckedChange={(on) =>
              change({ festival: on ? { theme: 'festival', until: addDays(today, 6) } : null })
            }
            className="mt-0.5"
          />
        </div>
        {form.festival ? (
          <div className="flex flex-wrap items-end gap-3 rounded-md bg-surface-muted p-3">
            <div className="w-28">
              <ThemeSample theme={form.festival.theme} dark={false} />
            </div>
            <label className="block space-y-1">
              <span className="block">{t('settings.appearance.festivalTheme')}</span>
              <Select
                value={form.festival.theme}
                onChange={(event) =>
                  form.festival &&
                  change({ festival: { ...form.festival, theme: themeOf(event.target.value) } })
                }
              >
                {themes.map((theme) => (
                  <option key={theme} value={theme}>
                    {themeName(theme)}
                  </option>
                ))}
              </Select>
            </label>
            <label className="block space-y-1">
              <span className="block">{t('settings.appearance.festivalUntil')}</span>
              <Input
                type="date"
                min={today}
                value={form.festival.until}
                onChange={(event) =>
                  form.festival &&
                  event.target.value &&
                  change({ festival: { ...form.festival, until: event.target.value } })
                }
              />
            </label>
          </div>
        ) : null}
      </div>

      <div className="flex items-center gap-3">
        <Button
          type="submit"
          variant="primary"
          disabled={state === 'saving' || !dirty}
          className="min-w-24"
        >
          {state === 'saving' ? t('common.saving') : t('common.save')}
        </Button>
        {state === 'saved' ? (
          <span role="status" className="animate-fade-in text-success">
            {t('common.saved')}
          </span>
        ) : null}
      </div>
    </form>
  );
}
