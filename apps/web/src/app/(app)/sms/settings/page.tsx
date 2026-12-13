import { PERMISSIONS } from '@bag-erp/shared';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { PageHeader } from '@/components/ui/page-header';
import { SmsSettingsForm } from '@/features/sms/settings-form';
import { BusinessNotice } from '@/features/sms/business-notice';
import { SmsTabs } from '@/features/sms/sms-tabs';
import { serverApi } from '@/lib/api';
import { userCan } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('sms');
  return { title: t('tabs.settings') };
}

export default async function SmsSettingsPage() {
  if (!(await userCan(PERMISSIONS.SMS_MANAGE))) {
    return <AccessDenied />;
  }
  const [t, api] = await Promise.all([getTranslations(), serverApi()]);
  const { data: setup } = await api.GET('/api/v1/sms/setup');

  return (
    <>
      <PageHeader title={t('sms.title')} subtitle={t('sms.subtitle')} />
      <SmsTabs current="settings" />
      <BusinessNotice />
      {setup ? <SmsSettingsForm setup={setup} /> : null}
    </>
  );
}
