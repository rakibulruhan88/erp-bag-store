import type { ThemeName } from '@bag-erp/shared';
import { cn } from '@/lib/cn';

/**
 * A tiny screen drawn in one theme: top bar, menu, a card with text, a
 * button, a link and a chart line. It sets `data-theme` (and `dark`) on its
 * own box, so the colours are the theme's real tokens whatever the page is in.
 */
export function ThemeSample({ theme, dark }: { theme: ThemeName; dark: boolean }) {
  return (
    <div
      data-theme={theme}
      className={cn(
        'overflow-hidden rounded-md bg-background shadow-card',
        // The `dark` class gives the theme's dark half; the text colour must be
        // set here too, since this box sits inside a page in another theme.
        dark && 'dark',
        'text-foreground',
      )}
      aria-hidden
    >
      <div className="flex h-4 items-center gap-1 bg-topbar px-1.5">
        <span className="size-1.5 rounded-xs bg-topbar-foreground" />
        <span className="h-1.5 flex-1 rounded-full bg-topbar-hover" />
      </div>
      <div className="flex h-16">
        <div className="w-7 space-y-1 bg-nav px-1 py-1.5">
          <span className="block h-1.5 rounded-xs bg-nav-active" />
          <span className="block h-1 w-4 rounded-full bg-muted-foreground/50" />
          <span className="block h-1 w-3.5 rounded-full bg-muted-foreground/50" />
        </div>
        <div className="flex-1 p-1.5">
          <div className="space-y-1 rounded-sm bg-surface p-1.5 shadow-card">
            <span className="block h-1 w-8 rounded-full bg-foreground" />
            <span className="block h-1 w-12 rounded-full bg-muted-foreground/60" />
            <div className="flex items-end gap-1 pt-0.5">
              <span className="h-2.5 w-7 rounded-xs bg-accent" />
              <span className="h-1 w-5 rounded-full bg-link" />
              <span className="ml-auto h-2.5 w-1 rounded-t-xs bg-chart-1" />
              <span className="h-1.5 w-1 rounded-t-xs bg-chart-1" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
