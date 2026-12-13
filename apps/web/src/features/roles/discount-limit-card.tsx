'use client';

import { cleanAmount } from '@bag-erp/shared';
import type { ManagedRole } from '@bag-erp/shared';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { FormError } from '@/components/ui/form-error';
import { errorKeyOf, type ErrorKey } from '@/lib/api-error';
import { browserApi } from '@/lib/browser-api';

const trimZeros = (value: string | null) => (value === null ? '' : String(Number(value)));

/**
 * How much discount a role's holders may give on one sale. Editable on
 * built-in roles too: it is the shop's rule, not the software's.
 */
export function DiscountLimitCard({ role, editable }: { role: ManagedRole; editable: boolean }) {
  const t = useTranslations();
  const router = useRouter();
  const [failure, setFailure] = useState<ErrorKey | null>(null);
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const gives = role.permissions.includes('discount.give');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    // "10%", "১০", "৳2,000" all read as plain numbers.
    const value = (name: string) => {
      const text = cleanAmount(String(form.get(name) ?? '').replace('%', ''));
      return text === '' ? null : text;
    };
    setState('saving');
    setFailure(null);
    try {
      const { data, error } = await browserApi.PUT('/api/v1/roles/{id}/discount-limit', {
        params: { path: { id: role.id } },
        body: { percent: value('percent'), amount: value('amount') },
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
    setState('idle');
  }

  return (
    <Card className="p-4">
      <h2 className="text-sm font-semibold">{t('roles.discountTitle')}</h2>
      {role.key === 'owner' ? (
        <p className="mt-1 text-muted-foreground">{t('roles.discountOwner')}</p>
      ) : !gives ? (
        <p className="mt-1 text-muted-foreground">{t('roles.discountNoRight')}</p>
      ) : (
        <form
          onSubmit={submit}
          onChange={() => setState('idle')}
          className="mt-1 space-y-3.5"
          noValidate
        >
          <p className="text-muted-foreground">{t('roles.discountBody')}</p>
          {failure ? <FormError>{t(`errors.${failure}`)}</FormError> : null}
          <div className="grid max-w-md gap-3 sm:grid-cols-2">
            <Field
              label={t('roles.discountPercent')}
              name="percent"
              inputMode="decimal"
              defaultValue={trimZeros(role.discountLimit.percent)}
              className="text-right tabular-nums"
              disabled={!editable}
            />
            <Field
              label={t('roles.discountAmount')}
              name="amount"
              inputMode="decimal"
              defaultValue={trimZeros(role.discountLimit.amount)}
              className="text-right tabular-nums"
              disabled={!editable}
            />
          </div>
          {editable ? (
            <div className="flex items-center gap-3">
              <Button type="submit" variant="primary" disabled={state === 'saving'}>
                {state === 'saving' ? t('common.saving') : t('common.save')}
              </Button>
              {state === 'saved' ? (
                <span role="status" className="animate-fade-in text-success">
                  {t('roles.discountSaved')}
                </span>
              ) : null}
            </div>
          ) : null}
        </form>
      )}
    </Card>
  );
}
