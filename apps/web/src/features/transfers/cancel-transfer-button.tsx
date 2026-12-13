'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { explain } from '@/features/purchasing/explain';
import { VoidButton } from '@/features/purchasing/void-button';
import { browserApi } from '@/lib/browser-api';
import { announceTransferChange } from './transfer-notices';

/** Cancels a transfer before anything is sent; the sending side's word is "decline". */
export function CancelTransferButton({
  transferId,
  number,
  declining,
}: {
  transferId: string;
  number: string;
  declining: boolean;
}) {
  const t = useTranslations();
  const router = useRouter();
  return (
    <VoidButton
      label={declining ? t('transfers.decline') : t('transfers.cancel')}
      title={
        declining ? t('transfers.declineTitle', { number }) : t('transfers.cancelTitle', { number })
      }
      description={declining ? t('transfers.declineBody') : t('transfers.cancelBody')}
      dismissLabel={t('transfers.keep')}
      onVoid={async (reason) => {
        try {
          const { data, error } = await browserApi.POST('/api/v1/stock-transfers/{id}/cancel', {
            params: { path: { id: transferId } },
            body: { reason },
          });
          if (data) {
            announceTransferChange();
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
