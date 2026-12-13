import type { PurchaseOrderStatus } from '@bag-erp/shared';
import { useTranslations } from 'next-intl';
import { StatusBadge } from '@/components/ui/status-badge';

const ORDER_TONE = {
  DRAFT: 'neutral',
  ORDERED: 'info',
  PARTIAL: 'warning',
  RECEIVED: 'success',
  CLOSED: 'neutral',
  CANCELLED: 'neutral',
} as const;

export function OrderStatusBadge({ status }: { status: PurchaseOrderStatus }) {
  const t = useTranslations('purchasing.orderStatuses');
  return <StatusBadge tone={ORDER_TONE[status]}>{t(status)}</StatusBadge>;
}

/** Posted documents stand; voided ones are kept, marked. */
export function DocumentStatusBadge({ status }: { status: 'POSTED' | 'VOIDED' }) {
  const t = useTranslations('purchasing.documentStatuses');
  return <StatusBadge tone={status === 'POSTED' ? 'success' : 'neutral'}>{t(status)}</StatusBadge>;
}
