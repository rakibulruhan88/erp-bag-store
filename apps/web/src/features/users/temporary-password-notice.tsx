'use client';

import { Check, Copy } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';

/** A one-time password, shown exactly once for the administrator to pass on. */
export function TemporaryPasswordNotice({
  name,
  username,
  password,
}: {
  name: string;
  username: string;
  password: string;
}) {
  const t = useTranslations();
  const [copied, setCopied] = useState(false);

  async function copy() {
    await navigator.clipboard.writeText(password);
    setCopied(true);
  }

  return (
    <div role="status" className="animate-fade-in rounded-md bg-info-subtle p-3 text-info">
      <p className="font-semibold">{t('users.tempTitle')}</p>
      <p className="mt-0.5">{t('users.tempBody', { name })}</p>
      <dl
        lang="en"
        className="mt-2.5 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 font-mono text-control"
      >
        <dt className="font-sans" lang={undefined}>
          {t('users.username')}
        </dt>
        <dd className="select-all">{username}</dd>
        <dt className="font-sans" lang={undefined}>
          {t('auth.password')}
        </dt>
        <dd className="select-all">{password}</dd>
      </dl>
      <Button size="sm" className="mt-2.5" onClick={copy}>
        {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
        {copied ? t('common.copied') : t('common.copy')}
      </Button>
    </div>
  );
}
