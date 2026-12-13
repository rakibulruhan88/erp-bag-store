import type { ManagedUser } from '@bag-erp/shared';
import { getTranslations } from 'next-intl/server';
import { StatusBadge } from '@/components/ui/status-badge';

/** Everything worth knowing about an account at a glance, as badges. */
export async function UserStatus({ user }: { user: ManagedUser }) {
  const t = await getTranslations('users');

  return (
    <span className="flex flex-wrap gap-1.5">
      {user.isActive ? (
        <StatusBadge tone="success">{t('active')}</StatusBadge>
      ) : (
        <StatusBadge tone="neutral">{t('inactive')}</StatusBadge>
      )}
      {user.lockedUntil ? <StatusBadge tone="danger">{t('locked')}</StatusBadge> : null}
      {user.isActive && user.mustChangePassword ? (
        <StatusBadge tone="warning">{t('mustChangePassword')}</StatusBadge>
      ) : null}
      {user.mfaEnrolled ? <StatusBadge tone="info">{t('twoFactorOn')}</StatusBadge> : null}
    </span>
  );
}
