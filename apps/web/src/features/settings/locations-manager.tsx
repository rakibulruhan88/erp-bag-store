'use client';

import {
  LOCATION_MARKS,
  NEW_LOCATION_TYPES,
  type LocationMark,
  type ManagedLocation,
} from '@bag-erp/shared';
import { Check, Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { MarkSwatch } from '@/components/location-dot';
import { Button } from '@/components/ui/button';
import { ConfirmButton } from '@/components/ui/confirm-button';
import { Dialog } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { FormError } from '@/components/ui/form-error';
import { Select } from '@/components/ui/select';
import { StatusBadge } from '@/components/ui/status-badge';
import { errorKeyOf } from '@/lib/api-error';
import { browserApi } from '@/lib/browser-api';
import { cn } from '@/lib/cn';

/**
 * Stores, the warehouse and the factory: add one, change its name, colour and
 * receipt contacts, close it or open it again. Only a place nothing has
 * happened at can be deleted; any other is closed, so its history stays.
 */
export function LocationsManager({ locations }: { locations: ManagedLocation[] }) {
  const t = useTranslations();
  const router = useRouter();
  /** The place being edited, or 'new' while adding one. */
  const [editing, setEditing] = useState<ManagedLocation | 'new' | null>(null);

  /** Runs one action and returns the message to show if it was refused. */
  async function act(
    run: () => Promise<{ error?: unknown; response: Response }>,
  ): Promise<string | void> {
    try {
      const { error, response } = await run();
      if (response.ok) {
        router.refresh();
        return;
      }
      return t(`errors.${errorKeyOf(error)}`);
    } catch {
      return t('errors.UNEXPECTED');
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <Button onClick={() => setEditing('new')}>
          <Plus aria-hidden />
          {t('settings.places.add')}
        </Button>
      </div>
      <ul className="divide-y divide-border">
        {locations.map((place) => (
          <li
            key={place.id}
            className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
          >
            <div className="min-w-0 space-y-0.5">
              <p className="flex flex-wrap items-center gap-2">
                {place.mark ? <MarkSwatch mark={place.mark} className="size-2.5" /> : null}
                <span className="font-medium">{place.name}</span>
                <span className="whitespace-nowrap text-muted-foreground tabular-nums">
                  {place.code}
                </span>
                <span className="text-muted-foreground">
                  {t(`settings.places.types.${place.type}`)}
                </span>
                {place.isActive ? null : (
                  <StatusBadge tone="neutral">{t('settings.places.closed')}</StatusBadge>
                )}
              </p>
              {place.address || place.phone ? (
                <p className="text-xs text-muted-foreground">
                  {[place.address, place.phone].filter(Boolean).join(', ')}
                </p>
              ) : null}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => setEditing(place)}>
                {t('settings.places.edit')}
              </Button>
              {place.type === 'HEAD_OFFICE' ? null : place.isActive ? (
                <ConfirmButton
                  size="sm"
                  label={t('settings.places.close')}
                  title={t('settings.places.closeTitle', { place: place.name })}
                  description={t('settings.places.closeBody')}
                  confirmLabel={t('settings.places.close')}
                  onConfirm={() =>
                    act(() =>
                      browserApi.POST('/api/v1/locations/{id}/close', {
                        params: { path: { id: place.id } },
                      }),
                    )
                  }
                />
              ) : (
                <ConfirmButton
                  size="sm"
                  label={t('settings.places.reopen')}
                  title={t('settings.places.reopenTitle', { place: place.name })}
                  description={t('settings.places.reopenBody')}
                  confirmLabel={t('settings.places.reopen')}
                  onConfirm={() =>
                    act(() =>
                      browserApi.POST('/api/v1/locations/{id}/reopen', {
                        params: { path: { id: place.id } },
                      }),
                    )
                  }
                />
              )}
              {place.used || place.type === 'HEAD_OFFICE' ? null : (
                <ConfirmButton
                  size="sm"
                  label={t('settings.places.delete')}
                  title={t('settings.places.deleteTitle', { place: place.name })}
                  description={t('settings.places.deleteBody')}
                  confirmLabel={t('settings.places.delete')}
                  danger
                  variant="ghost"
                  onConfirm={() =>
                    act(() =>
                      browserApi.DELETE('/api/v1/locations/{id}', {
                        params: { path: { id: place.id } },
                      }),
                    )
                  }
                />
              )}
            </div>
          </li>
        ))}
      </ul>

      {editing ? (
        <PlaceDialog
          place={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            router.refresh();
          }}
        />
      ) : null}
    </div>
  );
}

function PlaceDialog({
  place,
  onClose,
  onSaved,
}: {
  /** `null` while adding a new place. */
  place: ManagedLocation | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations();
  const [mark, setMark] = useState<LocationMark | null>(place?.mark ?? null);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? '').trim();
    setPending(true);
    setFailure(null);
    try {
      const details = { name: text('name'), mark, phone: text('phone'), address: text('address') };
      const { error, response } = place
        ? await browserApi.PATCH('/api/v1/locations/{id}', {
            params: { path: { id: place.id } },
            body: details,
          })
        : await browserApi.POST('/api/v1/locations', {
            body: { ...details, code: text('code'), type: typeOf(text('type')) },
          });
      if (response.ok) {
        onSaved();
        return;
      }
      setFailure(t(`errors.${errorKeyOf(error)}`));
    } catch {
      setFailure(t('errors.UNEXPECTED'));
    }
    setPending(false);
  }

  return (
    <Dialog
      open
      onOpenChange={(next) => !pending && !next && onClose()}
      title={place ? t('settings.places.editTitle') : t('settings.places.addTitle')}
      footer={
        <>
          <Button onClick={onClose} disabled={pending}>
            {t('common.cancel')}
          </Button>
          <Button
            variant="primary"
            type="submit"
            form="place-form"
            disabled={pending}
            className="min-w-24"
          >
            {pending ? t('common.saving') : t('common.save')}
          </Button>
        </>
      }
    >
      <form id="place-form" onSubmit={submit} className="space-y-3.5 p-4" noValidate>
        {failure ? <FormError>{failure}</FormError> : null}
        <Field
          label={t('settings.places.name')}
          name="name"
          defaultValue={place?.name ?? ''}
          maxLength={100}
          autoComplete="off"
          required
        />
        {place ? (
          <p className="text-muted-foreground">
            {t('settings.places.fixed', {
              code: place.code,
              type: t(`settings.places.types.${place.type}`),
            })}
          </p>
        ) : (
          <div className="grid gap-3.5 sm:grid-cols-2">
            <Field
              label={t('settings.places.code')}
              hint={t('settings.places.codeHint')}
              name="code"
              maxLength={10}
              autoComplete="off"
              className="uppercase"
              required
            />
            <label className="block space-y-1.5">
              <span className="block font-medium">{t('settings.places.type')}</span>
              <Select name="type" defaultValue="STORE">
                {NEW_LOCATION_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {t(`settings.places.types.${type}`)}
                  </option>
                ))}
              </Select>
            </label>
          </div>
        )}
        <fieldset className="space-y-1.5">
          <legend className="font-medium">{t('settings.places.colour')}</legend>
          <MarkChooser value={mark} onChange={setMark} />
        </fieldset>
        <Field
          label={t('settings.places.phone')}
          hint={t('settings.places.contactHint')}
          name="phone"
          inputMode="tel"
          defaultValue={place?.phone ?? ''}
          maxLength={30}
        />
        <Field
          label={t('settings.places.address')}
          name="address"
          defaultValue={place?.address ?? ''}
          maxLength={200}
        />
      </form>
    </Dialog>
  );
}

/** The kind picked in the form, read back as one of the kinds a place may be. */
function typeOf(value: string): (typeof NEW_LOCATION_TYPES)[number] {
  return NEW_LOCATION_TYPES.find((type) => type === value) ?? 'STORE';
}

function MarkChooser({
  value,
  onChange,
}: {
  value: LocationMark | null;
  onChange: (mark: LocationMark | null) => void;
}) {
  const t = useTranslations('settings.marks');
  const option = cn(
    'flex size-7 cursor-pointer items-center justify-center rounded-md',
    'transition-colors duration-150 ease-standard hover:bg-surface-hover',
    'has-checked:bg-surface-muted has-checked:ring-1 has-checked:ring-border-strong',
    'has-focus-visible:outline-2 has-focus-visible:outline-offset-1 has-focus-visible:outline-focus',
  );
  return (
    <div className="flex flex-wrap items-center gap-1">
      {LOCATION_MARKS.map((mark) => (
        <label key={mark} title={t(`colors.${mark}`)} className={option}>
          <input
            type="radio"
            name="mark"
            className="sr-only"
            checked={value === mark}
            onChange={() => onChange(mark)}
            aria-label={t(`colors.${mark}`)}
          />
          <MarkSwatch mark={mark} className="size-3.5" />
        </label>
      ))}
      <label
        className={cn(
          option,
          'w-auto gap-1 px-2 text-xs text-muted-foreground has-checked:text-foreground',
        )}
      >
        <input
          type="radio"
          name="mark"
          className="sr-only"
          checked={value === null}
          onChange={() => onChange(null)}
        />
        <Check className={cn('size-3.5', value !== null && 'invisible')} aria-hidden />
        {t('none')}
      </label>
    </div>
  );
}
