import { hasPermission, PERMISSIONS } from '@bag-erp/shared';
import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { StatusBadge } from '@/components/ui/status-badge';
import { ApprovalPinForm } from '@/features/security/approval-pin-form';
import { SignOutOthersButton, SignOutSessionButton } from '@/features/security/session-actions';
import { TwoFactorActions } from '@/features/security/two-factor-actions';
import { serverApi } from '@/lib/api';
import { requireUser } from '@/lib/session';
import { describeUserAgent } from '@/lib/user-agent';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('security');
  return { title: t('title') };
}

export default async function SecurityPage() {
  const [t, format, user, api] = await Promise.all([
    getTranslations('security'),
    getFormatter(),
    requireUser(),
    serverApi(),
  ]);
  const approves = hasPermission(user, PERMISSIONS.DISCOUNT_GIVE);
  const [status, sessionList, pin] = await Promise.all([
    api.GET('/api/v1/auth/mfa'),
    api.GET('/api/v1/auth/sessions'),
    approves ? api.GET('/api/v1/me/approval-pin') : Promise.resolve(null),
  ]);

  const enrolled = status.data?.enrolled ?? user.mfa.enrolled;
  const sessions = sessionList.data?.sessions ?? [];
  const others = sessions.filter((session) => !session.current);

  return (
    <>
      <PageHeader title={t('title')} subtitle={t('subtitle')} />

      <div className="space-y-4">
        <Card className="p-4">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold">{t('twoFactorTitle')}</h2>
            <StatusBadge tone={enrolled ? 'success' : 'neutral'}>
              {enrolled ? t('on') : t('off')}
            </StatusBadge>
          </div>
          <p className="mt-1 mb-3 text-muted-foreground">
            {enrolled
              ? t('recoveryLeft', { count: status.data?.recoveryCodesLeft ?? 0 })
              : t('offNote')}
          </p>
          <TwoFactorActions enrolled={enrolled} />
        </Card>

        {approves ? (
          <Card className="p-4">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold">{t('pinTitle')}</h2>
              <StatusBadge tone={pin?.data?.isSet ? 'success' : 'neutral'}>
                {pin?.data?.isSet ? t('on') : t('off')}
              </StatusBadge>
            </div>
            <p className="mt-1 mb-3 text-muted-foreground">{t('pinBody')}</p>
            <ApprovalPinForm />
          </Card>
        ) : null}

        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-start justify-between gap-3 p-4">
            <div>
              <h2 className="text-sm font-semibold">{t('sessionsTitle')}</h2>
              <p className="mt-1 text-muted-foreground">
                {others.length > 0 ? t('sessionsBody') : t('onlyThis')}
              </p>
            </div>
            {others.length > 0 ? <SignOutOthersButton /> : null}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-y border-border bg-surface-muted text-xs text-muted-foreground">
                  <th scope="col" className="px-4 py-2 font-medium">
                    {t('device')}
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    {t('address')}
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    {t('lastActive')}
                  </th>
                  <th scope="col" className="px-4 py-2" />
                </tr>
              </thead>
              <tbody>
                {sessions.map((session) => (
                  <tr key={session.id} className="border-b border-border last:border-b-0">
                    <th scope="row" className="px-4 py-2.5 font-medium">
                      <span className="flex flex-wrap items-center gap-2">
                        {describeUserAgent(session.userAgent) ?? t('unknownDevice')}
                        {session.current ? (
                          <StatusBadge tone="info">{t('thisBrowser')}</StatusBadge>
                        ) : null}
                      </span>
                    </th>
                    <td lang="en" className="px-4 py-2.5 text-muted-foreground tabular-nums">
                      {session.ip ?? '—'}
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground tabular-nums">
                      {format.dateTime(new Date(session.lastActiveAt), {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </td>
                    <td className="px-4 py-2 text-right">
                      {session.current ? null : <SignOutSessionButton sessionId={session.id} />}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </>
  );
}
