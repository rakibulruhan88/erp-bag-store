import type { StockCountStatus } from '@bag-erp/shared';
import { useTranslations } from 'next-intl';
import { StatusBadge } from '@/components/ui/status-badge';

const TONE = { OPEN: 'info', SUBMITTED: 'success', CANCELLED: 'neutral' } as const;

export function CountStatusBadge({ status }: { status: StockCountStatus }) {
  const t = useTranslations('counts.statuses');
  return <StatusBadge tone={TONE[status]}>{t(status)}</StatusBadge>;
}
