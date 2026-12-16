'use client';

import type { ControlSettings } from '@bag-erp/shared';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { FormError } from '@/components/ui/form-error';
import { Switch } from '@/components/ui/switch';
import { errorKeyOf, type ErrorKey } from '@/lib/api-error';
import { browserApi } from '@/lib/browser-api';

/**
 * Whether the owner may decide their own corrections. Saved as soon as it is
 * switched: it is one choice, with nothing else on the form to wait for.
 */
export function ControlsForm({ settings }: { settings: ControlSettings }) {
  const t = useTranslations();
  const router = useRouter();
  const id = useId();
  const [on, setOn] = useState(settings.ownerSelfApproval);
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [failure, setFailure] = useState<ErrorKey | null>(null);

  async function change(next: boolean) {
    setOn(next);
    setState('saving');
    setFailure(null);
    try {
      const { data, error } = await browserApi.PUT('/api/v1/settings/controls', {
        body: { ownerSelfApproval: next },
      });
      if (data) {
        setState('saved');
        router.refresh();
        return;
      }
      setFailure(errorKeyOf(error));
    } catch {
      setFailure('UNEXPECTED');
    }
    setOn(!next);
    setState('idle');
  }

  return (
    <div className="space-y-3">
      {failure ? <FormError>{t(`errors.${failure}`)}</FormError> : null}
      <div className="flex items-start justify-between gap-4">
        <label htmlFor={id} className="space-y-1">
          <span className="block font-medium">{t('settings.ownerSelfApproval')}</span>
          <span className="block text-muted-foreground">{t('settings.ownerSelfApprovalHint')}</span>
        </label>
        <div className="mt-0.5 flex shrink-0 items-center gap-2">
          <span className="text-xs text-muted-foreground" aria-live="polite">
            {state === 'saving' ? t('common.saving') : state === 'saved' ? t('common.saved') : ''}
          </span>
          <Switch
            id={id}
            checked={on}
            disabled={state === 'saving'}
            onCheckedChange={(next) => void change(next)}
          />
        </div>
      </div>
    </div>
  );
}
