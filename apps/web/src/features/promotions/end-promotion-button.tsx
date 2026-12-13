'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ConfirmButton } from '@/components/ui/confirm-button';
import { explain } from '@/features/purchasing/explain';
import { browserApi } from '@/lib/browser-api';

/** Ends a promotion now; the counter stops applying it at once. */
export function EndPromotionButton({ id, name }: { id: string; name: string }) {
  const t = useTranslations();
  const router = useRouter();
  return (
    <ConfirmButton
      label={t('promotions.end')}
      title={t('promotions.endTitle', { name })}
      description={t('promotions.endBody')}
      confirmLabel={t('promotions.end')}
      danger
      onConfirm={async () => {
        try {
          const { data, error } = await browserApi.POST('/api/v1/promotions/{id}/end', {
            params: { path: { id } },
          });
          if (data) {
            router.refresh();
            return;
          }
          return explain(t, error);
        } catch {
          return t('errors.UNEXPECTED');
        }
      }}
    />
  );
}
