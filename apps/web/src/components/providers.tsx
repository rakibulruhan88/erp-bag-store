'use client';

import type { ColorMode } from '@bag-erp/shared';
import { ThemeProvider } from 'next-themes';

/**
 * `colorMode` is the remembered light/dark choice: it is what a browser that
 * has never stored one (a new computer) starts with, so a person who chose
 * dark does not see a light page first.
 */
export function Providers({
  children,
  colorMode,
}: {
  children: React.ReactNode;
  colorMode: ColorMode;
}) {
  return (
    <ThemeProvider
      attribute="class"
      defaultTheme={colorMode}
      enableSystem
      disableTransitionOnChange
    >
      {children}
    </ThemeProvider>
  );
}
