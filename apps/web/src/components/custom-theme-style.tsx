import { customTheme, isHexColor, themeRules } from '@bag-erp/shared';

/**
 * The Custom theme's colours, worked out from the business colour. The ten
 * presets live in themes.css; this one depends on a setting, so it is written
 * into the page. Renders nothing without a valid colour.
 */
export function CustomThemeStyle({ brandColor }: { brandColor: string | null }) {
  if (!brandColor || !isHexColor(brandColor)) {
    return null;
  }
  return <style>{themeRules('custom', customTheme(brandColor))}</style>;
}
