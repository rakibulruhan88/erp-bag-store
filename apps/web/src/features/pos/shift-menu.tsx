'use client';

import type { Shift } from '@bag-erp/shared';
import { ChevronDown, Lock, MinusCircle, PlusCircle } from 'lucide-react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Field } from '@/components/ui/field';
import { FormError } from '@/components/ui/form-error';
import { Textarea } from '@/components/ui/textarea';
import { explain } from '@/features/purchasing/explain';
import { browserApi } from '@/lib/browser-api';
import { cn } from '@/lib/cn';
import { formatMoney } from '@/lib/format';
import { moneyOf } from './cart';

type Open = null | 'IN' | 'OUT' | 'close';

/** The shift in the top bar: when it started, and cash in, cash out, close. */
export function ShiftMenu({
  shift,
  onChanged,
  onClosed,
  cartCount = 0,
}: {
  shift: Shift;
  onChanged: (shift: Shift) => void;
  onClosed: (shift: Shift) => void;
  /** Items in the sale on the counter, which closing the shift clears. */
  cartCount?: number;
}) {
  const t = useTranslations('pos');
  const format = useFormatter();
  const [open, setOpen] = useState<Open>(null);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="topbar" className="gap-2">
            <span className="font-semibold">{t('shift', { number: shift.number })}</span>
            <span className="hidden text-topbar-foreground/70 sm:inline">
              {t('since', {
                time: format.dateTime(new Date(shift.openedAt), { timeStyle: 'short' }),
              })}
            </span>
            <ChevronDown aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        {/* The dialog a choice opens takes the focus; the menu must not take it back. */}
        <DropdownMenuContent align="start" onCloseAutoFocus={(event) => event.preventDefault()}>
          <DropdownMenuItem onSelect={() => setOpen('IN')}>
            <PlusCircle aria-hidden />
            {t('cashIn')}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setOpen('OUT')}>
            <MinusCircle aria-hidden />
            {t('cashOut')}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setOpen('close')}>
            <Lock aria-hidden />
            {t('closeShift')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {open === 'IN' || open === 'OUT' ? (
        <CashDialog
          shift={shift}
          kind={open}
          onDone={(next) => {
            setOpen(null);
            if (next) {
              onChanged(next);
            }
          }}
        />
      ) : null}
      {open === 'close' ? (
        <CloseDialog
          shift={shift}
          cartCount={cartCount}
          onDone={(next) => {
            setOpen(null);
            if (next) {
              onClosed(next);
            }
          }}
        />
      ) : null}
    </>
  );
}

function CashDialog({
  shift,
  kind,
  onDone,
}: {
  shift: Shift;
  kind: 'IN' | 'OUT';
  onDone: (shift: Shift | null) => void;
}) {
  const t = useTranslations();
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function save() {
    const value = moneyOf(amount);
    if (value === null || Number(value) <= 0) {
      setFailure(t('pos.problems.BAD_AMOUNT'));
      return;
    }
    if (reason.trim().length < 3) {
      setFailure(t('purchasing.reasonRequired'));
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      const { data, error } = await browserApi.POST('/api/v1/shifts/{id}/cash', {
        params: { path: { id: shift.id } },
        body: { kind, amount: value, reason: reason.trim() },
      });
      if (data) {
        onDone(data);
        return;
      }
      setFailure(explain(t, error));
    } catch {
      setFailure(t('errors.UNEXPECTED'));
    }
    setPending(false);
  }

  return (
    <Dialog
      open
      onOpenChange={(next) => !next && !pending && onDone(null)}
      title={kind === 'IN' ? t('pos.cashMoveTitleIN') : t('pos.cashMoveTitleOUT')}
      footer={
        <>
          <Button onClick={() => onDone(null)} disabled={pending}>
            {t('common.cancel')}
          </Button>
          <Button
            variant="primary"
            className="min-w-24"
            onClick={() => void save()}
            disabled={pending}
          >
            {pending ? t('common.working') : t('pos.save')}
          </Button>
        </>
      }
    >
      <div className="space-y-3 p-4">
        <p className="text-muted-foreground">{t('pos.cashMoveBody')}</p>
        {failure ? <FormError>{failure}</FormError> : null}
        <Field
          label={t('pos.amount')}
          inputMode="decimal"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          className="text-right tabular-nums"
          autoFocus
        />
        <label className="block space-y-1">
          <span className="block text-control">{t('pos.reason')}</span>
          <Textarea
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={200}
            rows={2}
          />
        </label>
      </div>
    </Dialog>
  );
}

function CloseDialog({
  shift,
  cartCount,
  onDone,
}: {
  shift: Shift;
  cartCount: number;
  onDone: (shift: Shift | null) => void;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const [counted, setCounted] = useState('');
  const [note, setNote] = useState('');
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const money = (value: string | number) => formatMoney(value, locale);

  const value = counted.trim() === '' ? null : moneyOf(counted);
  const difference = value === null ? null : Number(value) - Number(shift.expectedCash);

  async function close() {
    if (value === null) {
      setFailure(t('pos.problems.BAD_AMOUNT'));
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      const { data, error } = await browserApi.POST('/api/v1/shifts/{id}/close', {
        params: { path: { id: shift.id } },
        body: { countedCash: value, note: note.trim() || null },
      });
      if (data) {
        onDone(data);
        return;
      }
      setFailure(explain(t, error));
    } catch {
      setFailure(t('errors.UNEXPECTED'));
    }
    setPending(false);
  }

  const cashSales = shift.sales.byMethod.find((entry) => entry.method === 'CASH')?.amount ?? '0';

  return (
    <Dialog
      open
      onOpenChange={(next) => !next && !pending && onDone(null)}
      title={t('pos.closeTitle', { number: shift.number })}
      footer={
        <>
          <Button onClick={() => onDone(null)} disabled={pending}>
            {t('common.cancel')}
          </Button>
          <Button
            variant="primary"
            className="min-w-24"
            onClick={() => void close()}
            disabled={pending}
          >
            {pending ? t('pos.closing') : t('pos.closeShift')}
          </Button>
        </>
      }
    >
      <div className="space-y-4 p-4">
        <p className="text-muted-foreground">{t('pos.closeBody')}</p>
        {cartCount > 0 ? (
          <p role="alert" className="rounded-md bg-warning-subtle px-3 py-2 text-warning">
            {t('pos.closeClearsCart', { count: cartCount })}
          </p>
        ) : null}
        {failure ? <FormError>{failure}</FormError> : null}
        <dl className="space-y-1.5 rounded-md bg-surface-muted p-3 tabular-nums">
          <Line term={t('pos.openingShort')} value={money(shift.openingCash)} />
          <Line term={t('pos.cashSales')} value={money(cashSales)} />
          {Number(shift.refunded) > 0 ? (
            <Line term={t('pos.refunded')} value={`−${money(shift.refunded)}`} />
          ) : null}
          {Number(shift.collected) > 0 ? (
            <Line term={t('pos.collected')} value={money(shift.collected)} />
          ) : null}
          {Number(shift.cashIn) > 0 ? (
            <Line term={t('pos.cashIn')} value={money(shift.cashIn)} />
          ) : null}
          {Number(shift.cashOut) > 0 ? (
            <Line term={t('pos.cashOut')} value={`−${money(shift.cashOut)}`} />
          ) : null}
          <div className="border-t border-border pt-1.5">
            <Line term={t('pos.expectedCash')} value={money(shift.expectedCash)} strong />
          </div>
        </dl>
        <Field
          label={t('pos.countedCash')}
          inputMode="decimal"
          value={counted}
          onChange={(event) => setCounted(event.target.value)}
          className="h-10 text-right text-base tabular-nums"
          autoFocus
        />
        {difference !== null ? (
          <p
            className={cn(
              'flex justify-between font-medium tabular-nums',
              difference < 0 ? 'text-danger' : difference > 0 ? 'text-warning' : 'text-success',
            )}
          >
            <span>
              {difference === 0
                ? t('pos.balanced')
                : difference < 0
                  ? t('pos.short')
                  : t('pos.over')}
            </span>
            <span>{difference === 0 ? null : money(Math.abs(difference).toFixed(2))}</span>
          </p>
        ) : null}
        <label className="block space-y-1">
          <span className="block text-control">{t('pos.note')}</span>
          <Textarea
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={500}
            rows={2}
          />
        </label>
      </div>
    </Dialog>
  );
}

function Line({ term, value, strong = false }: { term: string; value: string; strong?: boolean }) {
  return (
    <div className={cn('flex justify-between', strong && 'font-semibold')}>
      <dt className={strong ? undefined : 'text-muted-foreground'}>{term}</dt>
      <dd>{value}</dd>
    </div>
  );
}
