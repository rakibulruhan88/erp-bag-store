import { hasGlobalPermission, hasPermission, PERMISSIONS, type Promotion } from '@bag-erp/shared';
import { BadgePercent } from 'lucide-react';
import type { Metadata } from 'next';
import { getFormatter, getLocale, getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { Card, CardNotice } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { StatusBadge } from '@/components/ui/status-badge';
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table';
import { EndPromotionButton } from '@/features/promotions/end-promotion-button';
import { NewPromotionButton } from '@/features/promotions/new-promotion-button';
import { serverApi } from '@/lib/api';
import { formatNumber } from '@/lib/format';
import { requireUser } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('promotions');
  return { title: t('title') };
}

const TONE = { running: 'success', upcoming: 'info', ended: 'neutral' } as const;

/** The shop's date today. */
const today = () => new Date(Date.now() + 6 * 3_600_000).toISOString().slice(0, 10);

export default async function PromotionsPage() {
  const [t, format, locale, me, api] = await Promise.all([
    getTranslations(),
    getFormatter(),
    getLocale(),
    requireUser(),
    serverApi(),
  ]);
  if (!hasPermission(me, PERMISSIONS.CATALOG_VIEW)) {
    return <AccessDenied />;
  }
  const manages = hasGlobalPermission(me, PERMISSIONS.PROMOTION_MANAGE);
  const [{ data }, categories, places] = await Promise.all([
    api.GET('/api/v1/promotions'),
    manages ? api.GET('/api/v1/catalog/categories') : Promise.resolve(null),
    manages ? api.GET('/api/v1/locations') : Promise.resolve(null),
  ]);
  const rows: Promotion[] = data?.promotions ?? [];
  const day = (value: string) =>
    format.dateTime(new Date(`${value}T12:00:00+06:00`), { dateStyle: 'medium' });
  const action = manages ? (
    <NewPromotionButton
      today={today()}
      categories={(categories?.data?.categories ?? [])
        .filter((category) => category.isActive)
        .map((category) => {
          const parent = categories?.data?.categories.find(
            (entry) => entry.id === category.parentId,
          );
          return { id: category.id, name: category.name, parentName: parent?.name ?? null };
        })}
      stores={(places?.data?.locations ?? [])
        .filter((place) => place.type === 'STORE')
        .map((place) => ({ id: place.id, name: place.name }))}
    />
  ) : null;

  return (
    <>
      <PageHeader
        title={t('promotions.title')}
        subtitle={t('promotions.subtitle')}
        actions={action}
      />
      <Card className="overflow-hidden">
        {rows.length === 0 ? (
          <CardNotice
            flat
            icon={<BadgePercent aria-hidden />}
            title={t('promotions.emptyTitle')}
            action={action}
          >
            {t('promotions.emptyBody')}
          </CardNotice>
        ) : (
          <Table>
            <TableHead>
              <Th>{t('promotions.name')}</Th>
              <Th>{t('promotions.appliesTo')}</Th>
              <Th className="text-right">{t('promotions.percent')}</Th>
              <Th>{t('promotions.days')}</Th>
              <Th />
            </TableHead>
            <tbody>
              {rows.map((row) => (
                <Tr key={row.id}>
                  <Td>
                    <span className="flex items-center gap-2">
                      <span className="font-medium">{row.name}</span>
                      <StatusBadge tone={TONE[row.state]}>
                        {t(`promotions.states.${row.state}`)}
                      </StatusBadge>
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {t('promotions.used', { count: row.used })}
                    </span>
                  </Td>
                  <Td>
                    {row.product?.name ?? row.category?.name ?? t('promotions.everything')}
                    <span className="block text-xs text-muted-foreground">
                      {row.location?.name ?? t('promotions.allStores')}
                    </span>
                  </Td>
                  <Td className="text-right font-medium tabular-nums">
                    {formatNumber(Number(row.percent), locale)}%
                  </Td>
                  <Td className="whitespace-nowrap tabular-nums">
                    {t('promotions.dates', { from: day(row.startsOn), to: day(row.endsOn) })}
                  </Td>
                  <Td className="w-0 text-right whitespace-nowrap">
                    {manages && row.state !== 'ended' ? (
                      <EndPromotionButton id={row.id} name={row.name} />
                    ) : null}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
