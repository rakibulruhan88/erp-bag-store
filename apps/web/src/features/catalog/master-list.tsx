'use client';

import type { AttributeKind } from '@bag-erp/shared';
import { Check, Pencil, Plus, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormError } from '@/components/ui/form-error';
import { Input } from '@/components/ui/input';
import { StatusBadge } from '@/components/ui/status-badge';
import { errorKeyOf, type ErrorKey } from '@/lib/api-error';
import { browserApi } from '@/lib/browser-api';
import { cn } from '@/lib/cn';
import { formatNumber } from '@/lib/format';

export interface MasterItem {
  id: string;
  name: string;
  isActive: boolean;
  productCount?: number;
}

export type MasterResource = { type: 'brand' } | { type: 'attribute'; kind: AttributeKind };

/**
 * One editable list of names: brands, or the colours, sizes or materials of
 * variants. Entries are renamed or switched off, never deleted, so products
 * made with them keep their description.
 */
export function MasterList({
  title,
  resource,
  items,
  editable,
}: {
  title: string;
  resource: MasterResource;
  items: MasterItem[];
  editable: boolean;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const [failure, setFailure] = useState<ErrorKey | null>(null);
  const [pending, setPending] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);

  async function send(request: Promise<{ response: Response; error?: unknown }>): Promise<boolean> {
    setPending(true);
    setFailure(null);
    try {
      const { response, error } = await request;
      if (response.ok) {
        router.refresh();
        setPending(false);
        return true;
      }
      setFailure(errorKeyOf(error));
    } catch {
      setFailure('UNEXPECTED');
    }
    setPending(false);
    return false;
  }

  function update(item: MasterItem, change: { name?: string; isActive?: boolean }) {
    const body = { name: change.name ?? item.name, isActive: change.isActive ?? item.isActive };
    const params = { path: { id: item.id } };
    return resource.type === 'brand'
      ? send(browserApi.PUT('/api/v1/catalog/brands/{id}', { params, body }))
      : send(browserApi.PUT('/api/v1/catalog/attributes/{id}', { params, body }));
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const name = String(new FormData(form).get('name') ?? '').trim();
    if (!name) {
      return;
    }
    const created =
      resource.type === 'brand'
        ? await send(browserApi.POST('/api/v1/catalog/brands', { body: { name, isActive: true } }))
        : await send(
            browserApi.POST('/api/v1/catalog/attributes', { body: { kind: resource.kind, name } }),
          );
    if (created) {
      form.reset();
    }
  }

  async function rename(event: FormEvent<HTMLFormElement>, item: MasterItem) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get('name') ?? '').trim();
    if (name && (await update(item, { name }))) {
      setEditing(null);
    }
  }

  return (
    <Card className="flex flex-col overflow-hidden">
      <h2 className="p-4 pb-3 text-sm font-semibold">{title}</h2>

      {failure ? (
        <div className="px-4 pb-3">
          <FormError>{t(`errors.${failure}`)}</FormError>
        </div>
      ) : null}

      {items.length > 0 ? (
        <ul className="border-t border-border">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex min-h-10 items-center gap-2 border-b border-border px-4 py-1.5 last:border-b-0"
            >
              {editing === item.id ? (
                <form
                  onSubmit={(event) => rename(event, item)}
                  className="flex flex-1 items-center gap-1.5"
                >
                  <Input
                    name="name"
                    defaultValue={item.name}
                    aria-label={t('catalogData.newName')}
                    maxLength={100}
                    autoFocus
                    required
                  />
                  <Button
                    type="submit"
                    size="icon"
                    variant="primary"
                    aria-label={t('common.save')}
                    disabled={pending}
                  >
                    <Check aria-hidden />
                  </Button>
                  <Button
                    size="icon"
                    aria-label={t('common.cancel')}
                    onClick={() => setEditing(null)}
                  >
                    <X aria-hidden />
                  </Button>
                </form>
              ) : (
                <>
                  <span
                    className={cn('flex-1 truncate', !item.isActive && 'text-muted-foreground')}
                  >
                    {item.name}
                    {item.productCount ? (
                      <span className="ml-2 text-xs text-muted-foreground tabular-nums">
                        {t('catalogData.productCount', {
                          count: formatNumber(item.productCount, locale),
                        })}
                      </span>
                    ) : null}
                  </span>
                  {item.isActive ? null : (
                    <StatusBadge tone="neutral">{t('common.inactive')}</StatusBadge>
                  )}
                  {editable ? (
                    <>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`${t('common.edit')}: ${item.name}`}
                        onClick={() => {
                          setEditing(item.id);
                          setFailure(null);
                        }}
                      >
                        <Pencil aria-hidden />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={pending}
                        onClick={() => update(item, { isActive: !item.isActive })}
                      >
                        {item.isActive ? t('common.turnOff') : t('common.turnOn')}
                      </Button>
                    </>
                  ) : null}
                </>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="border-t border-border px-4 py-6 text-center text-muted-foreground">
          {t('catalogData.empty')}
        </p>
      )}

      {editable ? (
        <form
          onSubmit={create}
          className="mt-auto flex flex-wrap gap-2 border-t border-border bg-surface-muted p-3"
        >
          <Input
            name="name"
            placeholder={t('catalogData.newName')}
            aria-label={`${title}: ${t('catalogData.newName')}`}
            maxLength={100}
            className="min-w-32 flex-1"
            required
          />
          <Button type="submit" disabled={pending}>
            <Plus aria-hidden />
            {t('common.add')}
          </Button>
        </form>
      ) : null}
    </Card>
  );
}
