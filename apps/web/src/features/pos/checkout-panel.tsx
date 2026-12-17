'use client';

import {
  compareMoney,
  roundDownBy,
  SALE_PAYMENT_METHODS,
  type DiscountLimit,
  type PricedSale,
} from '@bag-erp/shared';
import { Plus, Ticket, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState, type RefObject } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { explain } from '@/features/purchasing/explain';
import { browserApi } from '@/lib/browser-api';
import { cn } from '@/lib/cn';
import { formatMoney, formatNumber } from '@/lib/format';
import {
  moneyOf,
  NEEDS_APPROVAL,
  type CartTotals,
  type PaymentLine,
  type SettledPayments,
} from './cart';
import { CustomerPicker, type CounterCustomer } from './customer-picker';

const ROUND_STEPS = [10, 50, 100] as const;

/**
 * Discount on the bill and payments, which scroll when there are many; under
 * them, always in sight, the total, the cash and the button that completes the sale.
 */
export function CheckoutPanel({
  totals,
  limit,
  billDiscount,
  onBillDiscount,
  discountRef,
  payments,
  onPayments,
  tendered,
  onTendered,
  settled,
  canComplete,
  pending,
  onComplete,
  stockProblem,
  lineNames,
  approvedBy,
  onAskApproval,
  onClearApproval,
  customer,
  onCustomer,
  slipNumber = '',
  customerAccess,
  creditOver = null,
}: {
  totals: CartTotals;
  limit: DiscountLimit;
  billDiscount: string;
  onBillDiscount: (value: string) => void;
  discountRef: RefObject<HTMLInputElement | null>;
  payments: PaymentLine[];
  onPayments: (payments: PaymentLine[]) => void;
  tendered: string;
  onTendered: (value: string) => void;
  settled: SettledPayments | null;
  canComplete: boolean;
  pending: boolean;
  onComplete: () => void;
  /** A line asks for more than this store has. */
  stockProblem: string | null;
  /** The cart's item names, in order, to say which one is below its floor. */
  lineNames: string[];
  /** The manager's username once they have typed their approval in. */
  approvedBy: string | null;
  onAskApproval: () => void;
  onClearApproval: () => void;
  customer: CounterCustomer | null;
  onCustomer: (customer: CounterCustomer | null) => void;
  /** What the cashier may do with customers here (see the POS context). */
  customerAccess: { find: boolean; add: boolean; credit: boolean };
  /** An exchange slip number to start with, from a return's "Use at the counter". */
  slipNumber?: string;
  /** The customer's credit limit, when this sale's credit would take them past it. */
  creditOver?: string | null;
}) {
  const tAll = useTranslations();
  const [slipOpen, setSlipOpen] = useState(slipNumber !== '');
  const [slipText, setSlipText] = useState(slipNumber);
  const [slipBusy, setSlipBusy] = useState(false);
  const [slipFailure, setSlipFailure] = useState<string | null>(null);
  const t = useTranslations('pos');
  const locale = useLocale();
  const money = (value: string) => formatMoney(value, locale);
  const sale: PricedSale | null = totals.sale;
  const total = sale?.total ?? '0.00';
  const hasCash = payments.some((payment) => payment.method === 'CASH');
  const discountApproval = NEEDS_APPROVAL.includes(totals.problem);
  const needsApproval = discountApproval || creditOver !== null;
  const belowName = totals.below[0] === undefined ? '' : (lineNames[totals.below[0]] ?? '');
  const creditWithoutCustomer =
    customer === null && payments.some((payment) => payment.method === 'CREDIT');
  const problem =
    (discountApproval && approvedBy ? null : totals.problem) ??
    settled?.problem ??
    (creditWithoutCustomer ? 'CREDIT_NEEDS_CUSTOMER' : null) ??
    (creditOver !== null && !approvedBy ? 'CREDIT_OVER_LIMIT' : null);
  // Credit is offered only where this cashier may give it; exchange slips are added by number.
  const methods = SALE_PAYMENT_METHODS.filter(
    (method) => method !== 'EXCHANGE' && (method !== 'CREDIT' || customerAccess.credit),
  );
  const moneyLines = payments.filter((payment) => payment.method !== 'EXCHANGE');

  async function addSlip() {
    const number = slipText.trim().toUpperCase();
    if (number === '') {
      return;
    }
    if (payments.some((payment) => payment.slip?.number === number)) {
      setSlipFailure(t('slipTwice', { number }));
      return;
    }
    setSlipBusy(true);
    setSlipFailure(null);
    const { data, error } = await browserApi.GET('/api/v1/sale-returns/slip', {
      params: { query: { number } },
    });
    setSlipBusy(false);
    if (!data) {
      setSlipFailure(explain(tAll, error));
      return;
    }
    if (compareMoney(data.exchangeLeft, '0') <= 0) {
      setSlipFailure(t('slipEmpty', { number: data.number }));
      return;
    }
    // A slip made out to a customer pays only for that customer's sale.
    if (data.customer && data.customer.id !== customer?.id) {
      setSlipFailure(t('slipOtherCustomer', { number: data.number, name: data.customer.name }));
      return;
    }
    const amount = compareMoney(data.exchangeLeft, total) < 0 ? data.exchangeLeft : total;
    onPayments([
      ...payments,
      {
        key: crypto.randomUUID(),
        method: 'EXCHANGE',
        amount,
        reference: '',
        slip: { id: data.id, number: data.number, left: data.exchangeLeft },
      },
    ]);
    setSlipText('');
    setSlipOpen(false);
  }

  function update(key: string, patch: Partial<PaymentLine>) {
    onPayments(
      payments.map((payment) => (payment.key === key ? { ...payment, ...patch } : payment)),
    );
  }

  function split() {
    const unused = methods.find((method) => !payments.some((payment) => payment.method === method));
    if (!unused) {
      return;
    }
    onPayments([
      ...payments,
      { key: crypto.randomUUID(), method: unused, amount: '', reference: '' },
    ]);
  }

  const limitHint = !limit.allowed
    ? null
    : limit.percent !== null && limit.amount !== null
      ? t('limitHint', { percent: Number(limit.percent), amount: money(limit.amount) })
      : limit.percent !== null
        ? t('limitPercentOnly', { percent: Number(limit.percent) })
        : limit.amount !== null
          ? t('limitAmountOnly', { amount: money(limit.amount) })
          : null;

  return (
    <div className="contents lg:flex lg:min-h-0 lg:flex-1 lg:flex-col">
      <div className="scroll-quiet space-y-5 border-t border-border bg-surface p-4 max-lg:shrink-0 max-lg:grow lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:border-t-0">
        {customerAccess.find ? (
          <CustomerPicker
            customer={customer}
            onChange={onCustomer}
            canAdd={customerAccess.add}
            mayGiveCredit={customerAccess.credit}
            locked={pending}
          />
        ) : null}
        <dl className="space-y-1.5 tabular-nums">
          <div className="flex justify-between text-muted-foreground">
            <dt>{t('subtotal')}</dt>
            <dd>{sale || lineNames.length === 0 ? money(sale?.gross ?? '0') : '—'}</dd>
          </div>
          {sale && Number(sale.promoDiscount) > 0 ? (
            <div className="flex justify-between text-success">
              <dt>{t('promotions')}</dt>
              <dd>−{money(sale.promoDiscount)}</dd>
            </div>
          ) : null}
          {sale && Number(sale.discount) > 0 ? (
            <div className="flex justify-between text-muted-foreground">
              <dt>{t('discount')}</dt>
              <dd>−{money(sale.discount)}</dd>
            </div>
          ) : null}
        </dl>

        {limit.allowed ? (
          <section className="space-y-2">
            <label className="flex items-center justify-between gap-3">
              <span className="text-control">{t('billDiscount')}</span>
              <Input
                ref={discountRef}
                inputMode="decimal"
                placeholder={formatNumber(0, locale)}
                value={billDiscount}
                aria-invalid={
                  moneyOf(billDiscount) === null || totals.problem === 'BILL_DISCOUNT_TOO_BIG'
                }
                onChange={(event) => onBillDiscount(event.target.value)}
                className="h-10 w-28 text-right tabular-nums"
              />
            </label>
            {sale && Number(sale.subtotal) > 0 ? (
              <div className="flex flex-wrap items-center justify-end gap-1.5">
                <span className="mr-1 text-xs text-muted-foreground">{t('roundDown')}</span>
                {ROUND_STEPS.map((step) => (
                  <Button
                    key={step}
                    className="h-9 min-w-12 tabular-nums"
                    aria-label={t('roundTo', { step })}
                    onClick={() =>
                      onBillDiscount(roundDownBy(sale.subtotal, step).replace(/\.00$/, ''))
                    }
                  >
                    {formatNumber(step, locale)}
                  </Button>
                ))}
              </div>
            ) : null}
            {limitHint ? <p className="text-xs text-muted-foreground">{limitHint}</p> : null}
          </section>
        ) : null}

        <section className="space-y-2.5">
          <h2 className="text-control font-medium">{t('payment')}</h2>
          {payments.map((payment, index) =>
            payment.slip ? (
              <div key={payment.key} className="space-y-1.5 rounded-md border border-border p-2.5">
                <p className="flex items-center gap-1.5 text-control font-medium">
                  <Ticket className="size-4 text-muted-foreground" aria-hidden />
                  {t('methods.EXCHANGE')}
                  <span lang="en" className="tabular-nums text-muted-foreground">
                    {payment.slip.number}
                  </span>
                </p>
                <div className="flex items-center gap-2">
                  <Input
                    inputMode="decimal"
                    value={payment.amount}
                    onChange={(event) => update(payment.key, { amount: event.target.value })}
                    aria-label={`${payment.slip.number}: ${t('amount')}`}
                    className="h-10 flex-1 text-right tabular-nums"
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={t('removePayment')}
                    onClick={() =>
                      onPayments(payments.filter((other) => other.key !== payment.key))
                    }
                  >
                    <X aria-hidden />
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground tabular-nums">
                  {t('slipLeft', { number: payment.slip.number, left: money(payment.slip.left) })}
                </p>
              </div>
            ) : (
              <div key={payment.key} className="space-y-2 rounded-md border border-border p-2.5">
                <div
                  className={cn('grid gap-1', methods.length > 6 ? 'grid-cols-4' : 'grid-cols-3')}
                >
                  {methods.map((method) => {
                    const taken = payments.some(
                      (other) => other.key !== payment.key && other.method === method,
                    );
                    return (
                      <button
                        key={method}
                        type="button"
                        disabled={taken}
                        aria-pressed={payment.method === method}
                        onClick={() => update(payment.key, { method })}
                        className={cn(
                          'h-10 rounded-md text-control font-medium transition-colors duration-150 ease-standard disabled:opacity-40',
                          payment.method === method
                            ? 'bg-accent text-accent-foreground'
                            : 'bg-surface-muted text-foreground hover:bg-surface-hover',
                        )}
                      >
                        {t(`methods.${method}`)}
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center gap-2">
                  <Input
                    inputMode="decimal"
                    value={payment.amount}
                    placeholder={
                      index === 0 ? `${t('theRest')}: ${money(settled?.amounts[0] ?? total)}` : '0'
                    }
                    onChange={(event) => update(payment.key, { amount: event.target.value })}
                    autoFocus={index > 0 && index === payments.length - 1}
                    aria-label={`${t(`methods.${payment.method}`)}: ${t('amount')}`}
                    className="h-10 flex-1 text-right tabular-nums"
                  />
                  {index > 0 ? (
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={t('removePayment')}
                      onClick={() =>
                        onPayments(payments.filter((other) => other.key !== payment.key))
                      }
                    >
                      <X aria-hidden />
                    </Button>
                  ) : null}
                </div>
                {payment.method === 'CASH' &&
                settled?.tendered &&
                tendered.trim() === '' &&
                payment.amount.trim() !== '' &&
                settled.amounts[index] !== undefined ? (
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {t('cashForBill', {
                      bill: money(settled.amounts[index] ?? '0'),
                      handed: money(settled.tendered),
                    })}
                  </p>
                ) : null}
                {payment.method !== 'CASH' && payment.method !== 'CREDIT' ? (
                  <Input
                    value={payment.reference}
                    placeholder={t('reference')}
                    maxLength={60}
                    onChange={(event) => update(payment.key, { reference: event.target.value })}
                    aria-label={t('reference')}
                  />
                ) : null}
              </div>
            ),
          )}
          {moneyLines.length < methods.length ? (
            <button
              type="button"
              onClick={split}
              className="flex items-center gap-1.5 rounded-sm font-medium text-link transition-colors duration-150 hover:underline"
            >
              <Plus className="size-4" aria-hidden />
              {t('split')}
            </button>
          ) : null}
          {slipOpen ? (
            <form
              className="space-y-1.5"
              onSubmit={(event) => {
                event.preventDefault();
                void addSlip();
              }}
            >
              <div className="flex items-center gap-2">
                <Input
                  value={slipText}
                  placeholder="RET-00001"
                  maxLength={20}
                  autoFocus
                  aria-label={t('slipNumber')}
                  onChange={(event) => setSlipText(event.target.value)}
                  className="h-10 flex-1 tabular-nums"
                />
                <Button type="submit" className="min-w-24" disabled={slipBusy}>
                  {slipBusy ? t('slipFinding') : t('slipFind')}
                </Button>
              </div>
              {slipFailure ? (
                <p role="alert" className="text-xs text-danger">
                  {slipFailure}
                </p>
              ) : null}
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setSlipOpen(true)}
              className="flex items-center gap-1.5 rounded-sm font-medium text-link transition-colors duration-150 hover:underline"
            >
              <Ticket className="size-4" aria-hidden />
              {t('useSlip')}
            </button>
          )}
        </section>
      </div>

      <div className="sticky bottom-0 z-10 space-y-2.5 border-t border-border bg-surface p-4 pb-[max(1rem,env(safe-area-inset-bottom))] lg:static">
        <p className="flex items-baseline justify-between gap-3">
          <span className="text-sm font-medium">{t('total')}</span>
          <span className="text-3xl font-semibold tracking-tight tabular-nums">
            {sale || lineNames.length === 0 ? money(total) : '—'}
          </span>
        </p>
        {hasCash ? (
          <label className="flex items-center justify-between gap-3">
            <span className="text-control">{t('cashReceived')}</span>
            <Input
              inputMode="decimal"
              value={tendered}
              placeholder={money(settled?.tendered ?? settled?.cash ?? '0')}
              onChange={(event) => onTendered(event.target.value)}
              className="h-10 w-32 text-right tabular-nums"
            />
          </label>
        ) : null}
        {hasCash && settled?.change ? (
          <p className="flex items-baseline justify-between gap-3 tabular-nums">
            <span className="text-control">{t('change')}</span>
            <span className="text-lg font-semibold text-success">{money(settled.change)}</span>
          </p>
        ) : null}
        {needsApproval && approvedBy ? (
          <p className="flex items-center justify-between gap-2 rounded-md bg-info-subtle px-3 py-2 text-control text-info">
            <span>{t('approvedBy', { name: approvedBy })}</span>
            <button
              type="button"
              aria-label={t('removeApproval')}
              onClick={onClearApproval}
              className="relative rounded-sm p-0.5 transition-colors duration-150 after:absolute after:top-1/2 after:left-1/2 after:size-10 after:-translate-1/2 hover:bg-info/10"
            >
              <X className="size-4" aria-hidden />
            </button>
          </p>
        ) : null}
        {stockProblem ? (
          <p role="alert" className="text-control text-danger">
            {stockProblem}
          </p>
        ) : null}
        {problem && (sale || lineNames.length > 0) ? (
          <p role="alert" className="text-control text-danger">
            {problem === 'BELOW_MIN_PRICE'
              ? t('problems.BELOW_MIN_PRICE', { name: belowName })
              : problem === 'CREDIT_OVER_LIMIT'
                ? t('problems.CREDIT_OVER_LIMIT', { limit: money(creditOver ?? '0') })
                : t(`problems.${problem}`)}
          </p>
        ) : null}
        {needsApproval && !approvedBy && sale ? (
          <Button className="w-full" onClick={onAskApproval}>
            {t('askManager')}
          </Button>
        ) : null}
        <Button
          variant="primary"
          className="h-12 w-full text-base"
          disabled={!canComplete || pending}
          onClick={onComplete}
        >
          {pending ? t('completing') : t('complete')}
        </Button>
        <p className="flex flex-wrap justify-center gap-x-3 gap-y-1 text-xs text-muted-foreground max-lg:hidden">
          <Key keys="F2" label={t('keySearch')} />
          {limit.allowed ? <Key keys="F4" label={t('keyDiscount')} /> : null}
          <Key keys="Ctrl ↵" label={t('keyComplete')} />
        </p>
      </div>
    </div>
  );
}

function Key({ keys, label }: { keys: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1">
      <kbd className="rounded-sm border border-border bg-surface-muted px-1 font-sans text-2xs font-medium">
        {keys}
      </kbd>
      {label}
    </span>
  );
}
