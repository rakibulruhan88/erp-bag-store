import type { TransferDiscrepancy, TransferKind, TransferStatus } from '@bag-erp/shared';
import { useTranslations } from 'next-intl';
import { StatusBadge } from '@/components/ui/status-badge';

const STATUS_TONE = {
  REQUESTED: 'warning',
  APPROVED: 'info',
  DISPATCHED: 'info',
  RECEIVED: 'success',
  CANCELLED: 'neutral',
} as const;

export function TransferStatusBadge({
  status,
  discrepancy,
}: {
  status: TransferStatus;
  discrepancy: TransferDiscrepancy;
}) {
  const t = useTranslations('transfers');
  if (discrepancy === 'OPEN') {
    return <StatusBadge tone="danger">{t('discrepancies.OPEN')}</StatusBadge>;
  }
  return <StatusBadge tone={STATUS_TONE[status]}>{t(`statuses.${status}`)}</StatusBadge>;
}

/** Instant transfers are marked; standard ones need no label. */
export function TransferKindTag({ kind }: { kind: TransferKind }) {
  const t = useTranslations('transfers');
  if (kind !== 'INSTANT') {
    return null;
  }
  return (
    <span className="rounded-md border border-border px-1.5 text-xs font-medium text-muted-foreground">
      {t('kinds.INSTANT')}
    </span>
  );
}
