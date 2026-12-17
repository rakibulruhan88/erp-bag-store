import { hasGlobalPermission, PERMISSIONS } from '@bag-erp/shared';
import { ScrollText, Download } from 'lucide-react';
import type { Metadata } from 'next';
import { getFormatter, getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { Button } from '@/components/ui/button';
import { Card, CardNotice } from '@/components/ui/card';
import { FilterForm } from '@/components/ui/filter-form';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { Pagination } from '@/components/ui/pagination';
import { Select } from '@/components/ui/select';
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table';
import { serverApi } from '@/lib/api';
import { auditActionLabel } from '@/lib/labels';
import { requireUser } from '@/lib/session';
import { describeUserAgent } from '@/lib/user-agent';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('audit');
  return { title: t('title') };
}

/** The kinds offered in the filter: a module prefix the API matches on. */
const KINDS = ['auth.', 'user.', 'role.', 'product.', 'price.', 'stock.'] as const;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const isEmpty = (value: unknown) =>
  value === null || (typeof value === 'object' && Object.keys(value as object).length === 0);

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; kind?: string; from?: string; to?: string }>;
}) {
  const [t, format, me, params] = await Promise.all([
    getTranslations(),
    getFormatter(),
    requireUser(),
    searchParams,
  ]);
  if (!hasGlobalPermission(me, PERMISSIONS.AUDIT_VIEW)) {
    return <AccessDenied />;
  }

  const kind = KINDS.find((value) => value === params.kind);
  const from = params.from && DAY.test(params.from) ? params.from : undefined;
  const to = params.to && DAY.test(params.to) ? params.to : undefined;
  const page = Math.max(1, Number.parseInt(params.page ?? '1', 10) || 1);

  const api = await serverApi();
  const { data } = await api.GET('/api/v1/audit-logs', {
    params: { query: { page, pageSize: 50, action: kind, from, to } },
  });
  const entries = data?.items ?? [];

  return (
    <>
      <PageHeader
        title={t('audit.title')}
        subtitle={t('audit.subtitle')}
        actions={
          <a
            href={`/api/v1/audit-logs/export?${new URLSearchParams({
              ...(kind ? { action: kind } : {}),
              ...(from ? { from } : {}),
              ...(to ? { to } : {}),
            }).toString()}`}
            download
            className="inline-flex h-11 items-center justify-center md:h-9 gap-1.5 rounded-md bg-surface px-3 font-medium shadow-button transition-colors duration-150 ease-standard hover:bg-surface-hover"
          >
            <Download className="size-4" aria-hidden />
            {t('audit.exportCsv')}
          </a>
        }
      />

      <Card className="overflow-hidden">
        <FilterForm action="/audit" className="p-3">
          <label className="block space-y-1">
            <span className="block text-xs text-muted-foreground">{t('audit.kind')}</span>
            <Select name="kind" defaultValue={kind ?? ''} className="w-48">
              <option value="">{t('audit.kindAll')}</option>
              <option value="auth.">{t('audit.kindAuth')}</option>
              <option value="user.">{t('audit.kindUser')}</option>
              <option value="role.">{t('audit.kindRole')}</option>
              <option value="product.">{t('nav.products')}</option>
              <option value="price.">{t('permissionGroups.price')}</option>
              <option value="stock.">{t('audit.kindStock')}</option>
            </Select>
          </label>
          <label className="block space-y-1">
            <span className="block text-xs text-muted-foreground">{t('audit.from')}</span>
            <Input type="date" name="from" defaultValue={from} className="w-40" />
          </label>
          <label className="block space-y-1">
            <span className="block text-xs text-muted-foreground">{t('audit.to')}</span>
            <Input type="date" name="to" defaultValue={to} className="w-40" />
          </label>
          <Button type="submit">{t('common.filter')}</Button>
        </FilterForm>

        {entries.length > 0 ? (
          <Table>
            <TableHead>
              <Th>{t('audit.when')}</Th>
              <Th>{t('audit.who')}</Th>
              <Th>{t('audit.what')}</Th>
              <Th>{t('audit.address')}</Th>
            </TableHead>
            <tbody>
              {entries.map((entry) => (
                <Tr key={entry.id}>
                  <Td className="whitespace-nowrap text-muted-foreground tabular-nums">
                    {format.dateTime(new Date(entry.occurredAt), {
                      dateStyle: 'medium',
                      timeStyle: 'medium',
                    })}
                  </Td>
                  <Td>
                    {entry.actor ? (
                      <>
                        <span className="font-medium">{entry.actor.fullName}</span>
                        <span lang="en" className="block text-xs text-muted-foreground">
                          {entry.actor.username}
                        </span>
                      </>
                    ) : (
                      <span className="text-muted-foreground">{t('audit.system')}</span>
                    )}
                  </Td>
                  <Td>
                    {auditActionLabel(t, entry.action)}
                    <details className="mt-1 text-xs text-muted-foreground">
                      <summary className="w-fit cursor-pointer rounded-sm transition-colors duration-150 hover:text-foreground">
                        {t('audit.details')}
                      </summary>
                      <dl lang="en" className="mt-1.5 space-y-1 font-mono">
                        <div>
                          <dt className="inline text-foreground">{entry.action}</dt>
                          {entry.entityType ? (
                            <dd className="inline">
                              {' → '}
                              {entry.entityType} {entry.entityId}
                            </dd>
                          ) : null}
                        </div>
                        {isEmpty(entry.before) ? null : (
                          <div>
                            <dt className="font-sans">{t('audit.before')}</dt>
                            <dd className="break-all whitespace-pre-wrap">
                              {JSON.stringify(entry.before, null, 1)}
                            </dd>
                          </div>
                        )}
                        {isEmpty(entry.after) ? null : (
                          <div>
                            <dt className="font-sans">{t('audit.after')}</dt>
                            <dd className="break-all whitespace-pre-wrap">
                              {JSON.stringify(entry.after, null, 1)}
                            </dd>
                          </div>
                        )}
                        {entry.userAgent ? (
                          <div>
                            <dt className="inline font-sans">{t('audit.device')}: </dt>
                            <dd className="inline">
                              {describeUserAgent(entry.userAgent) ?? entry.userAgent}
                            </dd>
                          </div>
                        ) : null}
                        {entry.requestId ? (
                          <div>
                            <dt className="inline font-sans">{t('audit.requestId')}: </dt>
                            <dd className="inline">{entry.requestId}</dd>
                          </div>
                        ) : null}
                      </dl>
                    </details>
                  </Td>
                  <Td lang="en" className="whitespace-nowrap text-muted-foreground tabular-nums">
                    {entry.ip ?? '—'}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <div className="border-t border-border">
            <CardNotice flat icon={<ScrollText aria-hidden />} title={t('audit.emptyTitle')}>
              {t('audit.emptyBody')}
            </CardNotice>
          </div>
        )}

        {data ? <Pagination meta={data.meta} path="/audit" params={{ kind, from, to }} /> : null}
      </Card>
    </>
  );
}
