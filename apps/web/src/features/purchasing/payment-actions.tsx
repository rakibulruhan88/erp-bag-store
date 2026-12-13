'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { browserApi } from '@/lib/browser-api';
import { explain } from './explain';
import { VoidButton } from './void-button';

/** Voids a supplier payment, putting what it paid back on the balance. */
export function VoidPaymentButton({ paymentId, number }: { paymentId: string; number: string }) {
  const t = useTranslations();
  const router = useRouter();
  return (
    <VoidButton
      label={t('purchasing.void')}
      title={t('purchasing.voidPaymentTitle', { number })}
      description={t('purchasing.voidPaymentBody')}
      onVoid={async (reason) => {
        try {
          const { data, error } = await browserApi.POST('/api/v1/supplier-payments/{id}/void', {
            params: { path: { id: paymentId } },
            body: { reason },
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

/** Voids a goods receipt: its stock goes back out and its bill is cancelled. */
export function VoidReceiptButton({ receiptId, number }: { receiptId: string; number: string }) {
  const t = useTranslations();
  const router = useRouter();
  return (
    <VoidButton
      label={t('purchasing.void')}
      title={t('purchasing.voidReceiptTitle', { number })}
      description={t('purchasing.voidReceiptBody')}
      onVoid={async (reason) => {
        try {
          const { data, error } = await browserApi.POST('/api/v1/goods-receipts/{id}/void', {
            params: { path: { id: receiptId } },
            body: { reason },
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

/** Voids a return: the goods come back into stock and the credit is taken off. */
export function VoidReturnButton({ returnId, number }: { returnId: string; number: string }) {
  const t = useTranslations();
  const router = useRouter();
  return (
    <VoidButton
      label={t('purchasing.void')}
      title={t('purchasing.voidReturnTitle', { number })}
      description={t('purchasing.voidReturnBody')}
      onVoid={async (reason) => {
        try {
          const { data, error } = await browserApi.POST('/api/v1/purchase-returns/{id}/void', {
            params: { path: { id: returnId } },
            body: { reason },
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

/** Voids a production receipt: its bags leave stock again. */
export function VoidProductionButton({ receiptId, number }: { receiptId: string; number: string }) {
  const t = useTranslations();
  const router = useRouter();
  return (
    <VoidButton
      label={t('purchasing.void')}
      title={t('production.voidTitle', { number })}
      description={t('production.voidBody')}
      onVoid={async (reason) => {
        try {
          const { data, error } = await browserApi.POST('/api/v1/production-receipts/{id}/void', {
            params: { path: { id: receiptId } },
            body: { reason },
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
