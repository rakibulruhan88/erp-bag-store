import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { cn } from '@/lib/cn';

const TABS = [
  { key: 'messages', href: '/sms' },
  { key: 'templates', href: '/sms/templates' },
  { key: 'settings', href: '/sms/settings' },
] as const;

/** The three SMS pages, as tabs under the page title. */
export async function SmsTabs({ current }: { current: (typeof TABS)[number]['key'] }) {
  const t = await getTranslations('sms');
  return (
    <nav aria-label={t('title')} className="mb-4 flex gap-1 border-b border-border">
      {TABS.map((tab) => (
        <Link
          key={tab.key}
          href={tab.href}
          aria-current={tab.key === current ? 'page' : undefined}
          className={cn(
            '-mb-px flex h-9 items-center border-b-2 px-3 font-medium whitespace-nowrap',
            'transition-colors duration-150 ease-standard',
            tab.key === current
              ? 'border-foreground text-foreground'
              : 'border-transparent text-muted-foreground hover:text-foreground',
          )}
        >
          {t(`tabs.${tab.key}`)}
        </Link>
      ))}
    </nav>
  );
}
