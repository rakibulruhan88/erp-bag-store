'use client';

import { useTheme } from 'next-themes';
import { useEffect, useEffectEvent } from 'react';
import { formatAppearanceCookie, rootFontSize, type PageAppearance } from '@/lib/appearance';
import { rememberAppearance } from '@/lib/appearance-actions';

/**
 * Keeps the page in the look the account and the business's settings give
 * (worked out on the server by `resolveAppearance()`). The server already
 * drew the page in the remembered look; this corrects it when that memory is
 * out of date (another computer, the owner changed the default, a festival
 * ended) and updates the memory for the next page. Renders nothing.
 */
export function AppearanceSync({
  look,
  remembered,
}: {
  look: PageAppearance;
  /** The cookie the server read, so it is rewritten only when it differs. */
  remembered: string | undefined;
}) {
  const { theme: mode, setTheme } = useTheme();
  // Reads the current mode without being a reason to run again: following
  // `mode` would undo a choice just made in the menu, in the moment before
  // the page refreshes with the saved account.
  const followAccount = useEffectEvent((colorMode: PageAppearance['colorMode']) => {
    if (mode !== colorMode) {
      setTheme(colorMode);
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (root.dataset.theme !== look.theme) {
      root.dataset.theme = look.theme;
    }
    root.style.fontSize = rootFontSize(look.fontScale) ?? '';
  }, [look.theme, look.fontScale]);

  useEffect(() => {
    followAccount(look.colorMode);
  }, [look.colorMode]);

  const value = formatAppearanceCookie(look);
  useEffect(() => {
    if (remembered !== value) {
      void rememberAppearance(value);
    }
  }, [remembered, value]);

  return null;
}
