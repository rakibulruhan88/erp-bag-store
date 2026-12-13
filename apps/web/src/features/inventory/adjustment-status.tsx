import type { AdjustmentStatus } from '@bag-erp/shared';
import { useTranslations } from 'next-intl';
import { StatusBadge } from '@/components/ui/status-badge';

const TONE = { PENDING: 'warning', APPROVED: 'success', REJECTED: 'neutral' } as const;

export function AdjustmentStatusBadge({ status }: { status: AdjustmentStatus }) {
  const t = useTranslations('adjustments.statuses');
  return <StatusBadge tone={TONE[status]}>{t(status)}</StatusBadge>;
}
