'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ConfirmButton } from '@/components/ui/confirm-button';
import { browserApi } from '@/lib/browser-api';
import { explain } from './explain';

type Action = 'place' | 'close' | 'cancel';
const PATHS = {
  place: '/api/v1/purchase-orders/{id}/place',
  close: '/api/v1/purchase-orders/{id}/close',
  cancel: '/api/v1/purchase-orders/{id}/cancel',
} as const;

/** Places a draft, closes a part-received order, or cancels one; each asks first. */
export function OrderActionButton({ orderId, action }: { orderId: string; action: Action }) {
  const t = useTranslations();
  const router = useRouter();
  return (
    <ConfirmButton
      variant={action === 'place' ? 'primary' : 'secondary'}
      danger={action === 'cancel'}
      label={t(`purchasing.orderActions.${action}.label`)}
      title={t(`purchasing.orderActions.${action}.title`)}
      description={t(`purchasing.orderActions.${action}.body`)}
      confirmLabel={t(`purchasing.orderActions.${action}.label`)}
      onConfirm={async () => {
        try {
          const { data, error } = await browserApi.POST(PATHS[action], {
            params: { path: { id: orderId } },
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
