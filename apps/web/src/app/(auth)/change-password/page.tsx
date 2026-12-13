import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { ChangePasswordForm } from '@/features/auth/change-password-form';
import { getCurrentUser } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('auth');
  return { title: t('changePasswordTitle') };
}

export default async function ChangePasswordPage() {
  const [t, user] = await Promise.all([getTranslations('auth'), getCurrentUser()]);
  if (!user) {
    redirect('/login');
  }

  return (
    <>
      <h1 className="text-xl font-semibold tracking-tight">{t('changePasswordTitle')}</h1>
      <p className="mt-0.5 mb-4 text-muted-foreground">
        {user.mustChangePassword ? t('changePasswordRequired') : user.fullName}
      </p>
      <ChangePasswordForm username={user.username} />
      {user.mustChangePassword ? null : (
        <Link
          href="/"
          className="mt-4 block text-center text-control text-muted-foreground transition-colors duration-150 hover:text-foreground"
        >
          {t('backToApp')}
        </Link>
      )}
    </>
  );
}
