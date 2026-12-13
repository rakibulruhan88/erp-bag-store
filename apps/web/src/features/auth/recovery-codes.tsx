'use client';

import { Check, Copy } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';

/** Recovery codes, shown once. Latin letters and digits whatever the language. */
export function RecoveryCodeList({ codes }: { codes: string[] }) {
  const t = useTranslations('twoFactor');
  const [copied, setCopied] = useState(false);

  async function copy() {
    await navigator.clipboard.writeText(codes.join('\n'));
    setCopied(true);
  }

  return (
    <div>
      <ul
        lang="en"
        className="grid grid-cols-2 gap-x-6 gap-y-1.5 rounded-md bg-surface-muted p-3 font-mono text-control tabular-nums"
      >
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <Button size="sm" className="mt-2" onClick={copy}>
        {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
        {copied ? t('copied') : t('copy')}
      </Button>
    </div>
  );
}
