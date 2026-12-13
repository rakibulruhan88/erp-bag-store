'use client';

import type { StockLocation } from '@bag-erp/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormError } from '@/components/ui/form-error';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { errorKeyOf, type ErrorKey } from '@/lib/api-error';
import { browserApi } from '@/lib/browser-api';

/** Picks the place to count and opens the count. */
export function StartCountForm({ locations }: { locations: StockLocation[] }) {
  const t = useTranslations();
  const router = useRouter();
  const [failure, setFailure] = useState<{ key: ErrorKey; openId?: string } | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const note = String(form.get('note') ?? '').trim();
    setPending(true);
    setFailure(null);
    try {
      const { data, error } = await browserApi.POST('/api/v1/inventory/counts', {
        body: { locationId: String(form.get('locationId') ?? ''), note: note || null },
      });
      if (data) {
        router.push(`/inventory/counts/${data.id}`);
        return;
      }
      const details = (error as { details?: string[] } | undefined)?.details;
      setFailure({ key: errorKeyOf(error), openId: details?.[0] });
    } catch {
      setFailure({ key: 'UNEXPECTED' });
    }
    setPending(false);
  }

  return (
    <Card className="max-w-xl p-4">
      <form onSubmit={submit} className="space-y-3.5" noValidate>
        {failure ? (
          <FormError>
            {t(`errors.${failure.key}`)}{' '}
            {failure.openId ? (
              <Link href={`/inventory/counts/${failure.openId}`} className="underline">
                {t('counts.openExisting')}
              </Link>
            ) : null}
          </FormError>
        ) : null}
        <label className="block space-y-1">
          <span className="block">{t('counts.whereLabel')}</span>
          <Select name="locationId" defaultValue={locations[0]?.id}>
            {locations.map((location) => (
              <option key={location.id} value={location.id}>
                {location.name}
              </option>
            ))}
          </Select>
        </label>
        <label className="block space-y-1">
          <span className="block">{t('counts.noteLabel')}</span>
          <Textarea
            name="note"
            maxLength={500}
            rows={2}
            placeholder={t('counts.notePlaceholder')}
          />
        </label>
        <p className="text-muted-foreground">{t('counts.startHint')}</p>
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? t('counts.starting') : t('counts.start')}
        </Button>
      </form>
    </Card>
  );
}
