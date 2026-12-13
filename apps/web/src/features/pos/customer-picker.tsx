'use client';

import {
  creditLeft,
  isZeroMoney,
  type Customer,
  type CustomerKind,
  type CustomerSummary,
} from '@bag-erp/shared';
import { Contact, Plus, Search, UserPlus, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { StatusBadge } from '@/components/ui/status-badge';
import { CustomerFormDialog } from '@/features/customers/customer-form-dialog';
import { browserApi } from '@/lib/browser-api';
import { cn } from '@/lib/cn';
import { formatMoney } from '@/lib/format';

/** Who is buying, as the counter needs it. */
export interface CounterCustomer {
  id: string;
  code: string;
  name: string;
  phone: string;
  balance: string;
  /** Wholesale customers buy at wholesale prices. Missing on carts held before. */
  kind?: CustomerKind;
  /** The most they may owe; `null`: no limit. */
  creditLimit?: string | null;
}

const fromSummary = (row: CustomerSummary | Customer): CounterCustomer => ({
  id: row.id,
  code: row.code,
  name: row.name,
  phone: row.phone,
  balance: row.balance,
  kind: row.kind,
  creditLimit: row.creditLimit,
});

/**
 * The buyer of this sale: a walk-in customer by default. Choosing one is
 * needed only for credit; it also keeps the sale in their history.
 */
export function CustomerPicker({
  customer,
  onChange,
  canAdd,
  mayGiveCredit,
  locked,
}: {
  customer: CounterCustomer | null;
  onChange: (customer: CounterCustomer | null) => void;
  canAdd: boolean;
  mayGiveCredit: boolean;
  locked: boolean;
}) {
  const t = useTranslations('pos');
  const locale = useLocale();
  const [open, setOpen] = useState(false);

  if (customer) {
    return (
      <div className="flex items-start gap-3 rounded-md border border-border px-3 py-2">
        <Contact className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2">
            <span className="truncate font-medium">{customer.name}</span>
            {customer.kind === 'WHOLESALE' ? (
              <StatusBadge tone="info">{t('wholesaleBadge')}</StatusBadge>
            ) : null}
          </p>
          <p lang="en" className="text-xs text-muted-foreground tabular-nums">
            {customer.phone}
          </p>
          {!isZeroMoney(customer.balance) ? (
            <p className="text-xs text-warning tabular-nums">
              {t('customerOwes', { amount: formatMoney(customer.balance, locale) })}
            </p>
          ) : null}
          {customer.creditLimit ? (
            <p className="text-xs text-muted-foreground tabular-nums">
              {t('creditLeft', {
                amount: formatMoney(
                  creditLeft(customer.balance, customer.creditLimit) ?? '0',
                  locale,
                ),
                limit: formatMoney(customer.creditLimit, locale),
              })}
            </p>
          ) : null}
        </div>
        {locked ? null : (
          <button
            type="button"
            aria-label={t('removeCustomer')}
            onClick={() => onChange(null)}
            className="relative rounded-sm p-0.5 text-muted-foreground transition-colors duration-150 ease-standard after:absolute after:top-1/2 after:left-1/2 after:size-10 after:-translate-1/2 hover:bg-surface-hover hover:text-foreground"
          >
            <X className="size-4" aria-hidden />
          </button>
        )}
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        disabled={locked}
        onClick={() => setOpen(true)}
        className="flex w-full items-center gap-3 rounded-md border border-dashed border-border px-3 py-2 text-left transition-colors duration-150 ease-standard hover:bg-surface-muted disabled:opacity-50"
      >
        <Contact className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <span className="min-w-0 flex-1 truncate text-muted-foreground">{t('walkIn')}</span>
        <span className="flex items-center gap-1 font-medium text-link">
          <Plus className="size-4" aria-hidden />
          {t('addCustomer')}
        </span>
      </button>
      {open ? (
        <FindCustomer
          canAdd={canAdd}
          mayGiveCredit={mayGiveCredit}
          onClose={() => setOpen(false)}
          onPick={(picked) => {
            setOpen(false);
            onChange(picked);
          }}
        />
      ) : null}
    </>
  );
}

function FindCustomer({
  canAdd,
  mayGiveCredit,
  onClose,
  onPick,
}: {
  canAdd: boolean;
  mayGiveCredit: boolean;
  onClose: () => void;
  onPick: (customer: CounterCustomer) => void;
}) {
  const t = useTranslations('pos');
  const locale = useLocale();
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState<CustomerSummary[] | null>(null);
  /** Switched-off customers who match, shown so nobody adds them a second time. */
  const [off, setOff] = useState<CustomerSummary[]>([]);
  const [active, setActive] = useState(0);
  const [adding, setAdding] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Search as the cashier types, a moment after they stop.
  useEffect(() => {
    const text = search.trim();
    let current = true;
    const timer = setTimeout(
      () => {
        void (async () => {
          const { data } = await browserApi.GET('/api/v1/customers', {
            params: { query: { search: text || undefined, pageSize: 8 } },
          });
          const found = data?.items ?? [];
          const { data: switchedOff } =
            found.length === 0 && text
              ? await browserApi.GET('/api/v1/customers', {
                  params: { query: { search: text, filter: 'inactive', pageSize: 3 } },
                })
              : { data: undefined };
          if (current) {
            setRows(found);
            setOff(switchedOff?.items ?? []);
            setActive(0);
          }
        })().catch(() => undefined);
      },
      text ? 200 : 0,
    );
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [search]);

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    const list = rows ?? [];
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((index) => Math.min(index + 1, list.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((index) => Math.max(index - 1, 0));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const picked = list[active];
      if (picked) {
        onPick(fromSummary(picked));
      }
    }
  }

  return (
    <>
      <Dialog
        open={!adding}
        onOpenChange={(next) => !next && onClose()}
        title={t('chooseCustomer')}
        footer={
          canAdd ? (
            <Button onClick={() => setAdding(true)}>
              <UserPlus aria-hidden />
              {t('addCustomer')}
            </Button>
          ) : null
        }
      >
        <div className="border-b border-border p-3">
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              ref={inputRef}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              onKeyDown={onKeyDown}
              placeholder={t('customerSearch')}
              aria-label={t('customerSearch')}
              autoComplete="off"
              className="pl-8"
            />
          </div>
        </div>
        <ul
          role="listbox"
          aria-label={t('chooseCustomer')}
          className="max-h-80 overflow-y-auto py-1"
        >
          {rows !== null && rows.length === 0 && off.length === 0 ? (
            <li className="px-4 py-6 text-center text-muted-foreground">{t('noCustomerFound')}</li>
          ) : null}
          {off.map((row) => (
            <li key={row.id} className="flex items-center gap-3 px-4 py-2 text-muted-foreground">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{row.name}</span>
                <span lang="en" className="block text-xs tabular-nums">
                  {row.phone}
                </span>
              </span>
              <span className="text-xs">{t('customerOff')}</span>
            </li>
          ))}
          {(rows ?? []).map((row, index) => (
            <li key={row.id} role="option" aria-selected={index === active}>
              <button
                type="button"
                onClick={() => onPick(fromSummary(row))}
                onMouseEnter={() => setActive(index)}
                className={cn(
                  'flex w-full items-center gap-3 px-4 py-2 text-left transition-colors duration-150 ease-standard',
                  index === active ? 'bg-surface-hover' : 'bg-transparent',
                )}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{row.name}</span>
                  <span lang="en" className="block text-xs text-muted-foreground tabular-nums">
                    {row.phone}
                  </span>
                </span>
                {!isZeroMoney(row.balance) ? (
                  <span className="text-xs whitespace-nowrap text-warning tabular-nums">
                    {t('customerOwes', { amount: formatMoney(row.balance, locale) })}
                  </span>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      </Dialog>
      <CustomerFormDialog
        open={adding}
        onOpenChange={(next) => {
          setAdding(next);
          if (!next) {
            requestAnimationFrame(() => inputRef.current?.focus());
          }
        }}
        mayGiveCredit={mayGiveCredit}
        initialSearch={search.trim()}
        onCreated={(created) => onPick(fromSummary(created))}
      />
    </>
  );
}
