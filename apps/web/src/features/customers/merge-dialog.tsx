'use client';

import type { CustomerSummary } from '@bag-erp/shared';
import { Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { FormError } from '@/components/ui/form-error';
import { Input } from '@/components/ui/input';
import { explain } from '@/features/purchasing/explain';
import { browserApi } from '@/lib/browser-api';
import { cn } from '@/lib/cn';
import { formatMoney } from '@/lib/format';

/**
 * Finds the other record of the same person and merges it into this one:
 * its purchases and what it owes move here, and it is switched off.
 */
export function MergeButton({ customerId, name }: { customerId: string; name: string }) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [found, setFound] = useState<CustomerSummary[] | null>(null);
  const [chosen, setChosen] = useState<CustomerSummary | null>(null);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    const text = search.trim();
    if (!open || text.length < 2) {
      return;
    }
    const timer = setTimeout(() => {
      void browserApi
        .GET('/api/v1/customers', { params: { query: { search: text, pageSize: 8 } } })
        .then(({ data }) => setFound((data?.items ?? []).filter((item) => item.id !== customerId)));
    }, 250);
    return () => clearTimeout(timer);
  }, [search, open, customerId]);

  function toggle(next: boolean) {
    setOpen(next);
    setFailure(null);
    if (!next) {
      setSearch('');
      setFound(null);
      setChosen(null);
    }
  }

  async function merge() {
    if (!chosen) {
      return;
    }
    setPending(true);
    setFailure(null);
    const { error } = await browserApi.POST('/api/v1/customers/{id}/merge', {
      params: { path: { id: customerId } },
      body: { fromId: chosen.id },
    });
    setPending(false);
    if (error) {
      setFailure(explain(t, error));
      return;
    }
    toggle(false);
    router.refresh();
  }

  return (
    <>
      <Button onClick={() => setOpen(true)}>{t('customers.merge')}</Button>
      <Dialog
        open={open}
        onOpenChange={toggle}
        title={t('customers.mergeTitle', { name })}
        footer={
          <>
            <Button onClick={() => toggle(false)}>{t('customers.keepSeparate')}</Button>
            <Button
              variant="danger"
              className="min-w-24"
              disabled={!chosen || pending}
              onClick={() => void merge()}
            >
              {pending ? t('customers.merging') : t('customers.mergeConfirm', { name })}
            </Button>
          </>
        }
      >
        <div className="space-y-3 p-4">
          <p className="text-muted-foreground">{t('customers.mergeBody', { name })}</p>
          {failure ? <FormError>{failure}</FormError> : null}
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              value={search}
              autoFocus
              placeholder={t('customers.mergeSearch')}
              aria-label={t('customers.mergeSearch')}
              onChange={(event) => {
                setSearch(event.target.value);
                setChosen(null);
              }}
              className="pl-8"
            />
          </div>
          {found && found.length === 0 ? (
            <p className="text-muted-foreground">{t('customers.mergeNone')}</p>
          ) : null}
          {found && found.length > 0 ? (
            <ul role="listbox" aria-label={t('customers.mergeSearch')} className="space-y-1">
              {found.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={chosen?.id === item.id}
                    onClick={() => setChosen(item)}
                    className={cn(
                      'flex w-full items-center gap-3 rounded-md px-3 py-2 text-left transition-colors duration-150 ease-standard',
                      chosen?.id === item.id
                        ? 'bg-accent text-accent-foreground'
                        : 'hover:bg-surface-hover',
                    )}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{item.name}</span>
                      <span
                        className={cn(
                          'block text-xs tabular-nums',
                          chosen?.id === item.id
                            ? 'text-accent-foreground/80'
                            : 'text-muted-foreground',
                        )}
                      >
                        <span lang="en">{item.code}</span> {item.phone}
                      </span>
                    </span>
                    <span className="whitespace-nowrap tabular-nums">
                      {formatMoney(item.balance, locale)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </Dialog>
    </>
  );
}
