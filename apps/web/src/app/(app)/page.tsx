import { ChartNoAxesColumn } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { PageHeader } from '@/components/ui/page-header';

export default async function DashboardPage() {
  const t = await getTranslations('dashboard');

  return (
    <>
      <PageHeader title={t('title')} subtitle={t('subtitle')} />

      <section className="flex flex-col items-center rounded-lg border border-border bg-surface px-6 py-16 text-center">
        <span className="flex size-10 items-center justify-center rounded-md bg-surface-muted text-muted-foreground">
          <ChartNoAxesColumn className="size-5" aria-hidden />
        </span>
        <h2 className="mt-4 font-medium">{t('emptyTitle')}</h2>
        <p className="mt-1 max-w-sm text-muted-foreground">{t('emptyBody')}</p>
      </section>
    </>
  );
}
