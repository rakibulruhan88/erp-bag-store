import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { serverApi } from '@/lib/api';
import { userCan } from '@/lib/session';
import { PERMISSIONS } from '@bag-erp/shared';

/** SMS texts use the business's name and phone; says so when they are not set. */
export async function BusinessNotice() {
  const [t, api] = await Promise.all([getTranslations('sms'), serverApi()]);
  const { data } = await api.GET('/api/v1/settings/business');
  if (!data || (data.name.trim() && data.phone.trim())) {
    return null;
  }
  const canSet = await userCan(PERMISSIONS.SETTINGS_MANAGE);
  return (
    <p className="mb-4 rounded-md bg-warning-subtle px-3 py-2 text-warning">
      {t.raw('businessMissing')}{' '}
      {canSet ? (
        <Link href="/settings" className="font-medium underline">
          {t('businessLink')}
        </Link>
      ) : null}
    </p>
  );
}
