import { PERMISSIONS, SMS_EVENTS, smsTemplateDef } from '@bag-erp/shared';
import { ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { ButtonLink } from '@/components/ui/button-link';
import { TemplateEditor } from '@/features/sms/template-editor';
import { serverApi } from '@/lib/api';
import { userCan } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('sms');
  return { title: t('tabs.templates') };
}

export default async function SmsTemplatePage({ params }: { params: Promise<{ event: string }> }) {
  if (!(await userCan(PERMISSIONS.SMS_MANAGE))) {
    return <AccessDenied />;
  }
  const [t, { event: raw }, api] = await Promise.all([getTranslations(), params, serverApi()]);
  const event = SMS_EVENTS.find((entry) => entry === raw);
  if (!event) {
    notFound();
  }
  const [{ data: list }, { data: setup }, business] = await Promise.all([
    api.GET('/api/v1/sms/templates'),
    api.GET('/api/v1/sms/setup'),
    api.GET('/api/v1/settings/business'),
  ]);
  const template = list?.templates.find((entry) => entry.event === event);
  if (!template || !setup) {
    notFound();
  }
  const def = smsTemplateDef(event);

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1">
        <ButtonLink
          href="/sms/templates"
          variant="ghost"
          size="icon"
          className="-ml-1.5"
          aria-label={t('sms.tabs.templates')}
        >
          <ArrowLeft aria-hidden />
        </ButtonLink>
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{t(`sms.events.${event}`)}</h1>
          <p className="text-muted-foreground">{t(`sms.eventHelp.${event}`)}</p>
        </div>
      </div>
      <TemplateEditor
        event={event}
        automatic={def.automatic}
        variables={def.variables}
        defaultBody={def.defaultBody}
        initial={{ enabled: template.enabled, body: template.body }}
        smsOn={setup.settings.enabled}
        testMode={setup.settings.testMode}
        shopName={business.data?.name ?? ''}
        shopPhone={business.data?.phone ?? ''}
      />
    </>
  );
}
