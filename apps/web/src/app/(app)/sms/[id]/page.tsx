import { PERMISSIONS } from '@bag-erp/shared';
import { ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getFormatter, getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { ButtonLink } from '@/components/ui/button-link';
import { Card } from '@/components/ui/card';
import { PhonePreview } from '@/features/sms/phone-preview';
import { ResendButton } from '@/features/sms/resend-button';
import { SmsStatusBadge } from '@/features/sms/sms-status';
import { serverApi } from '@/lib/api';
import { userCan } from '@/lib/session';

const UUID = /^[0-9a-f-]{36}$/i;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('sms');
  return { title: t('details') };
}

export default async function SmsMessagePage({ params }: { params: Promise<{ id: string }> }) {
  if (!(await userCan(PERMISSIONS.SMS_MANAGE))) {
    return <AccessDenied />;
  }
  const [t, format, { id }] = await Promise.all([getTranslations(), getFormatter(), params]);
  if (!UUID.test(id)) {
    notFound();
  }
  const api = await serverApi();
  const { data: message } = await api.GET('/api/v1/sms/messages/{id}', {
    params: { path: { id } },
  });
  if (!message) {
    notFound();
  }
  const when = (iso: string | null) =>
    iso ? format.dateTime(new Date(iso), { dateStyle: 'medium', timeStyle: 'short' }) : '—';
  const help =
    message.status === 'LOGGED' || message.status === 'VALIDATED' || message.status === 'SENT'
      ? t(`sms.statusHelp.${message.status}`)
      : null;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
        <ButtonLink
          href="/sms"
          variant="ghost"
          size="icon"
          className="-ml-1.5"
          aria-label={t('sms.title')}
        >
          <ArrowLeft aria-hidden />
        </ButtonLink>
        <h1 lang="en" className="text-xl font-semibold tracking-tight tabular-nums">
          {message.phone}
        </h1>
        <SmsStatusBadge status={message.status} />
        <span className="ml-auto">
          <ResendButton id={message.id} />
        </span>
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-main-aside">
        <Card className="p-4">
          <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
            <Fact term={t('sms.event')}>{t(`sms.events.${message.event}`)}</Fact>
            <Fact term={t('sms.when')}>{when(message.createdAt)}</Fact>
            {message.customer ? (
              <Fact term={t('customers.customer')}>
                <Link
                  href={`/customers/${message.customer.id}`}
                  className="text-link hover:underline"
                >
                  {message.customer.name}
                </Link>
              </Fact>
            ) : null}
            {message.sale ? (
              <Fact term={t('salesList.sale')}>
                <Link
                  href={`/sales/${message.sale.id}`}
                  lang="en"
                  className="whitespace-nowrap text-link tabular-nums hover:underline"
                >
                  {message.sale.number}
                </Link>
              </Fact>
            ) : null}
            {message.payment ? (
              <Fact term={t('customers.ledgerTitle')}>
                <span lang="en" className="whitespace-nowrap tabular-nums">
                  {message.payment.number}
                </span>
              </Fact>
            ) : null}
            <Fact term={t('sms.sentBy')}>{message.sentBy?.fullName ?? t('sms.automatic')}</Fact>
            <Fact term={t('sms.gatewayName')}>{message.provider ?? '—'}</Fact>
            <Fact term={t('sms.sender')}>{message.senderId ?? '—'}</Fact>
            <Fact term={t('sms.attempts')}>{message.attempts}</Fact>
            <Fact term={t('sms.statuses.DELIVERED')}>{when(message.deliveredAt)}</Fact>
          </dl>
          {help ? <p className="mt-4 text-muted-foreground">{help}</p> : null}
          {message.error ? (
            <div className="mt-4 rounded-md bg-danger-subtle px-3 py-2 text-danger">
              <p className="text-xs font-medium">{t('sms.error')}</p>
              <p className="break-words">{message.error}</p>
            </div>
          ) : null}
        </Card>
        <PhonePreview title={t('sms.preview')} label={message.phone} text={message.body} />
      </div>
    </>
  );
}

function Fact({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{term}</dt>
      <dd>{children}</dd>
    </div>
  );
}
