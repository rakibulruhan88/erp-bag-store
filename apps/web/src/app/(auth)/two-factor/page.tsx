import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { TwoFactorSetup } from '@/features/auth/two-factor-setup';
import { getCurrentUser } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('twoFactor');
  return { title: t('title') };
}

export default async function TwoFactorPage({
  searchParams,
}: {
  searchParams: Promise<{ replace?: string }>;
}) {
  const [t, user, params] = await Promise.all([
    getTranslations('twoFactor'),
    getCurrentUser(),
    searchParams,
  ]);
  if (!user) {
    redirect('/login');
  }
  if (user.mustChangePassword) {
    redirect('/change-password');
  }
  const replace = user.mfa.enrolled && params.replace !== undefined;
  if (user.mfa.enrolled && !replace) {
    redirect('/account/security');
  }

  return (
    <>
      <h1 className="mb-3 text-xl font-semibold tracking-tight">{t('title')}</h1>
      <TwoFactorSetup required={user.mfa.required} replace={replace} userId={user.id} />
    </>
  );
}
