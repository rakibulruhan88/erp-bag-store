import Link from 'next/link';
import { getTranslations } from 'next-intl/server';

export default async function NotFound() {
  const t = await getTranslations('notFound');

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-6 text-center">
      <p className="text-sm font-medium text-muted-foreground tabular-nums">404</p>
      <h1 className="mt-2 text-2xl font-semibold">{t('title')}</h1>
      <p className="mt-2 max-w-sm text-muted-foreground">{t('body')}</p>
      <Link
        href="/"
        className="mt-5 inline-flex h-11 items-center justify-center md:h-9 rounded-md bg-accent px-3 font-medium text-accent-foreground shadow-button-primary transition-colors duration-150 hover:bg-accent-hover"
      >
        {t('back')}
      </Link>
    </main>
  );
}
