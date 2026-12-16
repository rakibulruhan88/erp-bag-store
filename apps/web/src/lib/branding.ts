import { DEFAULT_BRANDING, type PublicBranding } from '@bag-erp/shared';
import { cache } from 'react';
import { serverApi } from '@/lib/api';

/**
 * The business's name and pictures, read once per page. If the API cannot be
 * reached, the software's own name and initials are shown instead.
 */
export const getBranding = cache(async (): Promise<PublicBranding> => {
  try {
    const api = await serverApi();
    const { data } = await api.GET('/api/v1/branding');
    return data ?? { name: '', ...DEFAULT_BRANDING };
  } catch {
    return { name: '', ...DEFAULT_BRANDING };
  }
});
