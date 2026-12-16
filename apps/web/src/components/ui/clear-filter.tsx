import { X } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { ButtonLink } from './button-link';

/** Goes back to the whole list; shown beside the filters only while one is on. */
export async function ClearFilter({ href }: { href: string }) {
  const t = await getTranslations('common');
  return (
    <ButtonLink
      href={href}
      variant="ghost"
      size="icon"
      aria-label={t('clearFilter')}
      title={t('clearFilter')}
    >
      <X aria-hidden />
    </ButtonLink>
  );
}
