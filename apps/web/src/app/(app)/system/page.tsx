import type { HealthResponse } from '@bag-erp/shared';
import type { Metadata } from 'next';
import { getFormatter, getLocale, getTranslations } from 'next-intl/server';
import { PageHeader } from '@/components/ui/page-header';
import { StatusBadge } from '@/components/ui/status-badge';
import { serverApi } from '@/lib/api';
import { formatDuration } from '@/lib/format';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('system');
  return { title: t('title') };
}

/** `null` means the API itself did not answer. */
async function readHealth(): Promise<HealthResponse | null> {
  try {
    const { data, error } = await serverApi.GET('/api/v1/health');
    // A 503 still carries a body: the API is up but its database is not.
    return data ?? error ?? null;
  } catch {
    return null;
  }
}

export default async function SystemPage() {
  const [t, format, locale, health] = await Promise.all([
    getTranslations('system'),
    getFormatter(),
    getLocale(),
    readHealth(),
  ]);

  const apiUp = health !== null;
  const databaseUp = health?.database === 'up';

  const rows = [
    {
      name: t('api'),
      up: apiUp,
      detail: health
        ? `${t('version', { version: health.version })} · ${t('uptime', {
            duration: formatDuration(health.uptimeSeconds, locale),
          })}`
        : t('apiUnreachable'),
    },
    {
      name: t('database'),
      up: databaseUp,
      detail: !health ? t('databaseUnknown') : databaseUp ? t('databaseOk') : t('databaseDown'),
    },
  ];

  return (
    <>
      <PageHeader title={t('title')} subtitle={t('subtitle')} />

      <div className="overflow-hidden rounded-lg border border-border bg-surface">
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-border bg-surface-muted text-xs text-muted-foreground">
              <th scope="col" className="px-4 py-2.5 font-medium">
                {t('component')}
              </th>
              <th scope="col" className="px-4 py-2.5 font-medium">
                {t('status')}
              </th>
              <th scope="col" className="px-4 py-2.5 font-medium">
                {t('detail')}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.name} className="border-b border-border last:border-b-0">
                <th scope="row" className="px-4 py-3 font-medium">
                  {row.name}
                </th>
                <td className="px-4 py-3">
                  <StatusBadge tone={row.up ? 'success' : 'danger'}>
                    {row.up ? t('up') : t('down')}
                  </StatusBadge>
                </td>
                <td className="px-4 py-3 text-muted-foreground tabular-nums">{row.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="mt-3 text-xs text-muted-foreground tabular-nums">
        {t('checkedAt', {
          time: format.dateTime(new Date(), { dateStyle: 'medium', timeStyle: 'medium' }),
        })}
      </p>
    </>
  );
}
