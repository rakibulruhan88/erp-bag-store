import { hasPermission, PERMISSIONS, TRANSFER_VIEWS, type TransferView } from '@bag-erp/shared';
import { ArrowLeftRight, ArrowRight, Plus, Search } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { getFormatter, getLocale, getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { ButtonLink } from '@/components/ui/button-link';
import { Card, CardNotice } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { Pagination } from '@/components/ui/pagination';
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table';
import { TransferKindTag, TransferStatusBadge } from '@/features/transfers/statuses';
import { serverApi } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatNumber } from '@/lib/format';
import { requireUser } from '@/lib/session';
import { LocationDot } from '@/components/location-dot';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('transfers');
  return { title: t('title') };
}

const isView = (value: string | undefined): value is TransferView =>
  (TRANSFER_VIEWS as readonly string[]).includes(value ?? '');

export default async function TransfersPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; view?: string }>;
}) {
  const [t, format, locale, me, params] = await Promise.all([
    getTranslations(),
    getFormatter(),
    getLocale(),
    requireUser(),
    searchParams,
  ]);
  if (!hasPermission(me, PERMISSIONS.TRANSFER_VIEW)) {
    return <AccessDenied />;
  }
  const view = isView(params.view) ? params.view : 'all';
  const page = Math.max(1, Number.parseInt(params.page ?? '1', 10) || 1);
  const api = await serverApi();
  const [{ data }, { data: waiting }] = await Promise.all([
    api.GET('/api/v1/stock-transfers', { params: { query: { page, view } } }),
    api.GET('/api/v1/stock-transfers/action-count'),
  ]);
  const rows = data?.items ?? [];
  const mayAsk = hasPermission(me, PERMISSIONS.TRANSFER_REQUEST);

  return (
    <>
      <PageHeader
        title={t('transfers.title')}
        subtitle={t('transfers.subtitle')}
        actions={
          mayAsk ? (
            <>
              <ButtonLink href="/transfers/new">
                <Plus aria-hidden />
                {t('transfers.new')}
              </ButtonLink>
              <ButtonLink href="/transfers/find" variant="primary">
                <Search aria-hidden />
                {t('transfers.find')}
              </ButtonLink>
            </>
          ) : null
        }
      />
      <Card className="overflow-hidden">
        <div className="border-b border-border">
          <nav aria-label={t('transfers.title')} className="flex flex-wrap gap-x-1 px-2 pt-2">
            {TRANSFER_VIEWS.map((option) => (
              <Link
                key={option}
                href={option === 'all' ? '/transfers' : `/transfers?view=${option}`}
                aria-current={option === view ? 'page' : undefined}
                className={cn(
                  'flex h-9 items-center gap-1.5 border-b-2 px-3 font-medium whitespace-nowrap',
                  'transition-colors duration-150 ease-standard',
                  option === view
                    ? 'border-foreground text-foreground'
                    : 'border-transparent text-muted-foreground hover:text-foreground',
                )}
              >
                {t(`transfers.views.${option}`)}
                {option === 'action' && waiting && waiting.count > 0 ? (
                  <span className="rounded-full bg-foreground px-1.5 text-xs leading-5 text-background tabular-nums">
                    {formatNumber(waiting.count, locale)}
                  </span>
                ) : null}
              </Link>
            ))}
          </nav>
        </div>
        {rows.length === 0 ? (
          <CardNotice
            flat
            icon={<ArrowLeftRight aria-hidden />}
            title={t('transfers.emptyTitle')}
            action={
              view === 'all' && mayAsk ? (
                <ButtonLink href="/transfers/find" variant="primary">
                  <Search aria-hidden />
                  {t('transfers.find')}
                </ButtonLink>
              ) : null
            }
          >
            {view === 'action' ? t('transfers.emptyAction') : t('transfers.emptyBody')}
          </CardNotice>
        ) : (
          <Table>
            <TableHead>
              <Th>{t('transfers.transfer')}</Th>
              <Th>{t('transfers.route')}</Th>
              <Th>{t('transfers.items')}</Th>
              <Th className="text-right">{t('purchasing.units')}</Th>
              <Th>{t('transfers.status')}</Th>
            </TableHead>
            <tbody>
              {rows.map((row) => (
                <Tr key={row.id} className="transition-colors duration-150 hover:bg-surface-muted">
                  <Td className="whitespace-nowrap">
                    <span className="flex items-center gap-2">
                      <Link
                        href={`/transfers/${row.id}`}
                        lang="en"
                        className="tabular-nums font-medium hover:underline"
                      >
                        {row.number}
                      </Link>
                      <TransferKindTag kind={row.kind} />
                    </span>
                    <span className="block text-xs text-muted-foreground tabular-nums">
                      {format.dateTime(new Date(row.requestedAt), {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </span>
                  </Td>
                  <Td className="whitespace-nowrap">
                    <span className="inline-flex items-center gap-1.5">
                      <LocationDot locationId={row.from.id} />
                      {row.from.name}
                      <ArrowRight className="size-3.5 text-muted-foreground" aria-hidden />
                      <LocationDot locationId={row.to.id} />
                      {row.to.name}
                    </span>
                  </Td>
                  <Td className="max-w-56 truncate">
                    {row.firstItem}
                    {row.lineCount > 1 ? (
                      <span className="text-muted-foreground">
                        {' '}
                        +{formatNumber(row.lineCount - 1, locale)}
                      </span>
                    ) : null}
                  </Td>
                  <Td className="text-right tabular-nums">{formatNumber(row.units, locale)}</Td>
                  <Td>
                    <TransferStatusBadge status={row.status} discrepancy={row.discrepancy} />
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
        {data ? (
          <Pagination meta={data.meta} path="/transfers" params={view === 'all' ? {} : { view }} />
        ) : null}
      </Card>
    </>
  );
}
