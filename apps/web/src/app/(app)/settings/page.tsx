import {
  DEFAULT_CONTROL_SETTINGS,
  DEFAULT_SALES_SETTINGS,
  EMPTY_BUSINESS_PROFILE,
  PERMISSIONS,
} from '@bag-erp/shared';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { BusinessProfileForm } from '@/features/settings/business-profile-form';
import { ControlsForm } from '@/features/settings/controls-form';
import { SalesSettingsForm } from '@/features/settings/sales-settings-form';
import { serverApi } from '@/lib/api';
import { userCan } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('settings');
  return { title: t('title') };
}

export default async function SettingsPage() {
  if (!(await userCan(PERMISSIONS.SETTINGS_MANAGE))) {
    return <AccessDenied />;
  }
  const [t, api] = await Promise.all([getTranslations('settings'), serverApi()]);
  const [{ data: business }, { data: sales }, { data: controls }] = await Promise.all([
    api.GET('/api/v1/settings/business'),
    api.GET('/api/v1/settings/sales'),
    api.GET('/api/v1/settings/controls'),
  ]);

  return (
    <>
      <PageHeader title={t('title')} subtitle={t('subtitle')} />
      <div className="space-y-6">
        <Section title={t('businessTitle')} hint={t('businessHint')}>
          <BusinessProfileForm profile={business ?? EMPTY_BUSINESS_PROFILE} />
        </Section>
        <Section title={t('receiptTitle')} hint={t('receiptBody')}>
          <SalesSettingsForm settings={sales ?? DEFAULT_SALES_SETTINGS} />
        </Section>
        <Section title={t('controlsTitle')} hint={t('controlsHint')}>
          <ControlsForm settings={controls ?? DEFAULT_CONTROL_SETTINGS} />
        </Section>
      </div>
    </>
  );
}

/** A group of settings: its name and what it is for on the left, the form on the right. */
function Section({
  title,
  hint,
  children,
}: {
  title: string;
  hint: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid items-start gap-4 lg:grid-cols-settings">
      <div className="space-y-1 pt-1">
        <h2 className="text-sm font-semibold">{title}</h2>
        <p className="text-muted-foreground">{hint}</p>
      </div>
      <Card className="p-4">{children}</Card>
    </div>
  );
}
