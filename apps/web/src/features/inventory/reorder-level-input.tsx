'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Input } from '@/components/ui/input';
import { browserApi } from '@/lib/browser-api';
import { cn } from '@/lib/cn';

/**
 * The low-stock level of one item at one location, saved when the field is
 * left. Empty means the item is not watched.
 */
export function ReorderLevelInput({
  locationId,
  variantId,
  value,
  label,
}: {
  locationId: string;
  variantId: string;
  value: number | null;
  label: string;
}) {
  const t = useTranslations();
  const [text, setText] = useState(value === null ? '' : String(value));
  const [saved, setSaved] = useState(text);
  const [state, setState] = useState<'idle' | 'saving' | 'failed'>('idle');

  async function save() {
    const trimmed = text.trim();
    if (trimmed === saved) {
      return;
    }
    if (trimmed && !/^\d{1,7}$/.test(trimmed)) {
      setText(saved);
      setState('failed');
      return;
    }
    setState('saving');
    try {
      const { response } = await browserApi.PUT(
        '/api/v1/inventory/levels/{locationId}/{variantId}/reorder-level',
        {
          params: { path: { locationId, variantId } },
          body: { reorderLevel: trimmed ? Number(trimmed) : null },
        },
      );
      if (response.ok) {
        setSaved(trimmed);
        setState('idle');
        return;
      }
    } catch {
      // Shown below.
    }
    setText(saved);
    setState('failed');
  }

  return (
    <Input
      inputMode="numeric"
      value={text}
      placeholder={t('stock.notWatched')}
      onChange={(event) => {
        setText(event.target.value);
        setState('idle');
      }}
      onBlur={() => void save()}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.currentTarget.blur();
        }
      }}
      aria-label={t('stock.lowAtOf', { name: label })}
      aria-invalid={state === 'failed' || undefined}
      disabled={state === 'saving'}
      className={cn('ml-auto h-7 w-20 text-right tabular-nums')}
    />
  );
}
