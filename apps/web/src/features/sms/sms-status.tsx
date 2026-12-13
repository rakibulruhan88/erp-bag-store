import type { SmsStatus } from '@bag-erp/shared';
import { useTranslations } from 'next-intl';
import { StatusBadge } from '@/components/ui/status-badge';

const TONE: Record<SmsStatus, 'success' | 'warning' | 'danger' | 'info' | 'neutral'> = {
  QUEUED: 'neutral',
  RETRY: 'warning',
  SENT: 'info',
  DELIVERED: 'success',
  FAILED: 'danger',
  SKIPPED: 'neutral',
  VALIDATED: 'info',
  LOGGED: 'neutral',
};

export function SmsStatusBadge({ status }: { status: SmsStatus }) {
  const t = useTranslations('sms.statuses');
  return <StatusBadge tone={TONE[status]}>{t(status)}</StatusBadge>;
}
