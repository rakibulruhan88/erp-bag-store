import { hasPermission, PERMISSIONS } from '@bag-erp/shared';
import { ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { ButtonLink } from '@/components/ui/button-link';
import { CountStatusBadge } from '@/features/inventory/count-status';
import { CountWorkspace } from '@/features/inventory/count-workspace';
import { serverApi } from '@/lib/api';
import { requireUser } from '@/lib/session';

const UUID = /^[0-9a-f-]{36}$/i;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('counts');
  return { title: t('title') };
}

export default async function StockCountPage({ params }: { params: Promise<{ id: string }> }) {
  const [t, me, { id }] = await Promise.all([getTranslations(), requireUser(), params]);
  if (!hasPermission(me, PERMISSIONS.STOCK_VIEW)) {
    return <AccessDenied />;
  }
  if (!UUID.test(id)) {
    notFound();
  }
  const api = await serverApi();
  const { data: count } = await api.GET('/api/v1/inventory/counts/{id}', {
    params: { path: { id } },
  });
  if (!count) {
    notFound();
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
        <ButtonLink
          href="/inventory/counts"
          variant="ghost"
          size="icon"
          className="-ml-1.5"
          aria-label={t('counts.title')}
        >
          <ArrowLeft aria-hidden />
        </ButtonLink>
        <h1 lang="en" className="tabular-nums text-xl font-semibold tracking-tight">
          {count.number}
        </h1>
        <CountStatusBadge status={count.status} />
        <span className="text-muted-foreground">{count.location.name}</span>
      </div>
      {/* A new key after submitting or cancelling starts the workspace afresh. */}
      <CountWorkspace key={`${count.id}-${count.status}`} initial={count} />
    </>
  );
}
