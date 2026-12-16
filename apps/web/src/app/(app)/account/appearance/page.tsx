import { DEFAULT_BUSINESS_APPEARANCE } from '@bag-erp/shared';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { PageHeader } from '@/components/ui/page-header';
import { AppearanceForm } from '@/features/appearance/appearance-form';
import { serverApi } from '@/lib/api';
import { requireUser } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('appearance');
  return { title: t('title') };
}

/** Everyone's own: no permission needed, and only their own account changes. */
export default async function AppearancePage() {
  const [t, user, api] = await Promise.all([
    getTranslations('appearance'),
    requireUser(),
    serverApi(),
  ]);
  const { data } = await api.GET('/api/v1/settings/appearance');

  return (
    <>
      <PageHeader title={t('title')} subtitle={t('subtitle')} />
      <AppearanceForm initial={user.appearance} business={data ?? DEFAULT_BUSINESS_APPEARANCE} />
    </>
  );
}
