import {
  DEFAULT_BUSINESS_APPEARANCE,
  resolveAppearance,
  shopToday,
  type AuthUser,
} from '@bag-erp/shared';
import { cookies } from 'next/headers';
import { CustomThemeStyle } from '@/components/custom-theme-style';
import { LocationMarksProvider } from '@/components/location-dot';
import { serverApi } from '@/lib/api';
import { APPEARANCE_COOKIE } from '@/lib/appearance';
import { AppearanceSync } from './appearance-sync';

/**
 * What every signed-in screen shares besides the shell: the person's look
 * (kept in step with their account and the business's settings) and each
 * place's colour dot. Used by the app shell and by the counter.
 */
export async function PageLook({ user, children }: { user: AuthUser; children: React.ReactNode }) {
  const [api, cookieStore] = await Promise.all([serverApi(), cookies()]);
  const [{ data: business }, { data: marks }] = await Promise.all([
    api.GET('/api/v1/settings/appearance'),
    api.GET('/api/v1/locations/marks'),
  ]);
  // If the settings cannot be read, the defaults still give a usable page.
  const settings = business ?? DEFAULT_BUSINESS_APPEARANCE;
  const look = resolveAppearance(user.appearance, settings, shopToday());

  return (
    <LocationMarksProvider marks={marks?.marks ?? []}>
      <CustomThemeStyle brandColor={settings.brandColor} />
      <AppearanceSync look={look} remembered={cookieStore.get(APPEARANCE_COOKIE)?.value} />
      {children}
    </LocationMarksProvider>
  );
}
