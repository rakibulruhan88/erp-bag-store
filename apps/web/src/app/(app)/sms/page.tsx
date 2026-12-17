import { PERMISSIONS, SMS_STATUSES, smsMessageQuerySchema } from '@bag-erp/shared';
import { MessageSquareText } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { getFormatter, getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { FilterForm } from '@/components/ui/filter-form';
import { Button } from '@/components/ui/button';
import { ButtonLink } from '@/components/ui/button-link';
import { Card, CardNotice } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { Pagination } from '@/components/ui/pagination';
import { Select } from '@/components/ui/select';
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table';
import { SmsStatusBadge } from '@/features/sms/sms-status';
import { SmsTabs } from '@/features/sms/sms-tabs';
import { serverApi } from '@/lib/api';
import { userCan } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('sms');
  return { title: t('title') };
}

export default async function SmsMessagesPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; status?: string; customerId?: string }>;
}) {
  if (!(await userCan(PERMISSIONS.SMS_MANAGE))) {
    return <AccessDenied />;
  }
  const [t, format, params] = await Promise.all([getTranslations(), getFormatter(), searchParams]);
  const parsed = smsMessageQuerySchema.safeParse({
    page: params.page,
    status: params.status || undefined,
    customerId: params.customerId || undefined,
  });
  const query = parsed.success ? parsed.data : { page: 1, pageSize: 25 };
  const api = await serverApi();
  const { data } = await api.GET('/api/v1/sms/messages', { params: { query } });
  const rows = data?.items ?? [];
  const status = parsed.success ? parsed.data.status : undefined;
  const customerId = parsed.success ? parsed.data.customerId : undefined;

  return (
    <>
      <PageHeader title={t('sms.title')} subtitle={t('sms.subtitle')} />
      <SmsTabs current="messages" />
      <Card className="overflow-hidden">
        <FilterForm action="/sms" className="border-b border-border p-3">
          {customerId ? <input type="hidden" name="customerId" value={customerId} /> : null}
          <Select
            name="status"
            defaultValue={status ?? ''}
            className="w-44"
            aria-label={t('sms.status')}
          >
            <option value="">{t('sms.allStatuses')}</option>
            {SMS_STATUSES.map((option) => (
              <option key={option} value={option}>
                {t(`sms.statuses.${option}`)}
              </option>
            ))}
          </Select>
          <Button type="submit">{t('common.filter')}</Button>
        </FilterForm>
        {rows.length === 0 ? (
          <CardNotice
            flat
            icon={<MessageSquareText aria-hidden />}
            title={t('sms.emptyTitle')}
            action={
              status || customerId ? null : (
                <ButtonLink href="/sms/settings">{t('sms.tabs.settings')}</ButtonLink>
              )
            }
          >
            {t('sms.emptyBody')}
          </CardNotice>
        ) : (
          <Table>
            <TableHead>
              <Th>{t('sms.to')}</Th>
              <Th>{t('sms.message')}</Th>
              <Th>{t('sms.status')}</Th>
              <Th>{t('sms.when')}</Th>
            </TableHead>
            <tbody>
              {rows.map((row) => (
                <Tr key={row.id} className="transition-colors duration-150 hover:bg-surface-muted">
                  <Td className="whitespace-nowrap">
                    <Link
                      href={`/sms/${row.id}`}
                      lang="en"
                      className="font-medium tabular-nums hover:underline"
                    >
                      {row.phone}
                    </Link>
                    <span className="block text-xs text-muted-foreground">
                      {row.customer?.name ?? t(`sms.events.${row.event}`)}
                    </span>
                  </Td>
                  <Td className="max-w-md">
                    <span className="line-clamp-2 break-words">{row.body}</span>
                    <span className="block text-xs text-muted-foreground">
                      {t(`sms.events.${row.event}`)}
                      {', '}
                      {t('sms.length', { characters: row.body.length, segments: row.segments })}
                    </span>
                  </Td>
                  <Td>
                    <SmsStatusBadge status={row.status} />
                  </Td>
                  <Td className="whitespace-nowrap text-muted-foreground tabular-nums">
                    {format.dateTime(new Date(row.createdAt), {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
        {data ? <Pagination meta={data.meta} path="/sms" params={{ status, customerId }} /> : null}
      </Card>
    </>
  );
}
