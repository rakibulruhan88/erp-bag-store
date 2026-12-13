import { PERMISSIONS, smsTemplateDef } from '@bag-erp/shared';
import { ChevronRight } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { StatusBadge } from '@/components/ui/status-badge';
import { BusinessNotice } from '@/features/sms/business-notice';
import { SmsTabs } from '@/features/sms/sms-tabs';
import { serverApi } from '@/lib/api';
import { userCan } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('sms');
  return { title: t('tabs.templates') };
}

export default async function SmsTemplatesPage() {
  if (!(await userCan(PERMISSIONS.SMS_MANAGE))) {
    return <AccessDenied />;
  }
  const [t, api] = await Promise.all([getTranslations(), serverApi()]);
  const [{ data }, { data: setup }] = await Promise.all([
    api.GET('/api/v1/sms/templates'),
    api.GET('/api/v1/sms/setup'),
  ]);

  return (
    <>
      <PageHeader title={t('sms.title')} subtitle={t('sms.subtitle')} />
      <SmsTabs current="templates" />
      <BusinessNotice />
      {setup && !setup.settings.enabled ? (
        <p className="mb-4 rounded-md bg-warning-subtle px-3 py-2 text-warning">
          {t('sms.smsOffBadge')}.{' '}
          <Link href="/sms/settings" className="font-medium underline">
            {t('sms.tabs.settings')}
          </Link>
        </p>
      ) : null}
      <Card className="overflow-hidden">
        <ul className="divide-y divide-border">
          {(data?.templates ?? []).map((template) => {
            const automatic = smsTemplateDef(template.event).automatic;
            return (
              <li key={template.event}>
                <Link
                  href={`/sms/templates/${template.event}`}
                  className="flex items-center gap-4 px-4 py-3 transition-colors duration-150 ease-standard hover:bg-surface-muted"
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{t(`sms.events.${template.event}`)}</span>
                      {automatic ? (
                        <StatusBadge tone={template.enabled ? 'success' : 'neutral'}>
                          {template.enabled ? t('sms.on') : t('sms.off')}
                        </StatusBadge>
                      ) : (
                        <StatusBadge tone="info">{t('sms.byHand')}</StatusBadge>
                      )}
                    </span>
                    <span className="block text-muted-foreground">
                      {t(`sms.eventHelp.${template.event}`)}
                    </span>
                    <span className="mt-1 line-clamp-1 block text-xs text-muted-foreground">
                      {template.body}
                    </span>
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                </Link>
              </li>
            );
          })}
        </ul>
      </Card>
    </>
  );
}
