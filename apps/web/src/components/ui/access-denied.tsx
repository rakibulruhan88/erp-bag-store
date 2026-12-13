import { Lock } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { CardNotice } from './card';

/** Shown in place of a screen the user has no permission for. */
export async function AccessDenied() {
  const t = await getTranslations('accessDenied');

  return (
    <CardNotice icon={<Lock aria-hidden />} title={t('title')}>
      {t('body')}
    </CardNotice>
  );
}
