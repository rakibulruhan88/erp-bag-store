import {
  PERMISSIONS,
  type HealthResponse,
  type Reconciliation,
  type ReconciliationRunList,
} from '@bag-erp/shared';
import type { Metadata } from 'next';
import { getFormatter, getLocale, getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { StatusBadge } from '@/components/ui/status-badge';
import { serverApi } from '@/lib/api';
import { formatDuration, formatNumber } from '@/lib/format';
import { userCan } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('system');
  return { title: t('title') };
}

/** `null` means the API itself did not answer. */
async function readHealth(): Promise<HealthResponse | null> {
  try {
    const api = await serverApi();
    const { data, error } = await api.GET('/api/v1/health');
    // A 503 still carries a body: the API is up but its database is not.
    return data ?? error ?? null;
  } catch {
    return null;
  }
}

/** The kept checks: each night's, newest first. */
async function readRuns(): Promise<ReconciliationRunList | null> {
  try {
    const api = await serverApi();
    const { data } = await api.GET('/api/v1/inventory/reconciliation/runs');
    return data ?? null;
  } catch {
    return null;
  }
}

/** Every stock level checked against the ledger; `null` if the check could not run. */
async function readStockCheck(): Promise<Reconciliation | null> {
  try {
    const api = await serverApi();
    const { data } = await api.GET('/api/v1/inventory/reconciliation');
    return data ?? null;
  } catch {
    return null;
  }
}

export default async function SystemPage() {
  if (!(await userCan(PERMISSIONS.SYSTEM_VIEW))) {
    return <AccessDenied />;
  }

  const [t, format, locale, health, stock, runs] = await Promise.all([
    getTranslations('system'),
    getFormatter(),
    getLocale(),
    readHealth(),
    readStockCheck(),
    readRuns(),
  ]);
  const lastNight = runs?.runs.find((run) => run.trigger === 'NIGHTLY') ?? null;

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

      <Card className="overflow-hidden">
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-border bg-surface-muted text-xs text-muted-foreground">
              <th scope="col" className="px-4 py-2 font-medium">
                {t('component')}
              </th>
              <th scope="col" className="px-4 py-2 font-medium">
                {t('status')}
              </th>
              <th scope="col" className="px-4 py-2 font-medium">
                {t('detail')}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.name} className="border-b border-border last:border-b-0">
                <th scope="row" className="px-4 py-2.5 font-medium">
                  {row.name}
                </th>
                <td className="px-4 py-2.5">
                  <StatusBadge tone={row.up ? 'success' : 'danger'}>
                    {row.up ? t('up') : t('down')}
                  </StatusBadge>
                </td>
                <td className="px-4 py-2.5 text-muted-foreground tabular-nums">{row.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <p className="mt-3 px-1 text-xs text-muted-foreground tabular-nums">
        {t('checkedAt', {
          time: format.dateTime(new Date(), { dateStyle: 'medium', timeStyle: 'medium' }),
        })}
      </p>

      {stock ? (
        <Card className="mt-4 space-y-2 p-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold">{t('stockCheck')}</h2>
            <StatusBadge tone={stock.mismatches.length === 0 ? 'success' : 'danger'}>
              {stock.mismatches.length === 0 ? t('stockMatches') : t('stockDiffers')}
            </StatusBadge>
          </div>
          {stock.mismatches.length === 0 ? (
            <p className="text-muted-foreground">
              {t('stockOk', { count: formatNumber(stock.levels, locale) })}
            </p>
          ) : (
            <>
              <p className="text-danger">
                {t('stockMismatch', { count: formatNumber(stock.mismatches.length, locale) })}
              </p>
              <ul className="space-y-0.5 font-mono text-xs">
                {stock.mismatches.map((row) => (
                  <li key={`${row.locationCode}-${row.sku}`}>
                    {t('stockLine', {
                      location: row.locationCode,
                      sku: row.sku,
                      onHand: formatNumber(row.onHand, locale),
                      ledger: formatNumber(row.ledger, locale),
                    })}
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>
      ) : null}

      {runs ? (
        <Card className="mt-4 space-y-2 p-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold">{t('nightlyTitle')}</h2>
            {lastNight ? (
              <StatusBadge tone={lastNight.mismatches === 0 ? 'success' : 'danger'}>
                {lastNight.mismatches === 0 ? t('stockMatches') : t('stockDiffers')}
              </StatusBadge>
            ) : null}
          </div>
          <p className="text-muted-foreground">
            {lastNight
              ? t(lastNight.mismatches === 0 ? 'nightlyOk' : 'nightlyMismatch', {
                  time: format.dateTime(new Date(lastNight.ranAt), {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  }),
                  count: formatNumber(
                    lastNight.mismatches === 0 ? lastNight.levels : lastNight.mismatches,
                    locale,
                  ),
                })
              : t('nightlyNone')}
          </p>
        </Card>
      ) : null}
    </>
  );
}
