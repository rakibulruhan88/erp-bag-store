'use client';

import {
  multiplyMoney,
  nextTier,
  readAmount,
  readCount,
  tierReached,
  type PriceList,
} from '@bag-erp/shared';
import { Minus, Plus, ScanBarcode, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/cn';
import { formatMoney, formatNumber } from '@/lib/format';
import { listPriceOf, moneyOf, type CartLine, type RunningPromotion } from './cart';

/** The items being sold: quantity steppers, a discount per line, and stock here. */
export function CartTable({
  lines,
  lineTotals,
  prices = [],
  priceList = 'RETAIL',
  canTypePrice = false,
  onPrice,
  promotions = [],
  below = [],
  available,
  flash,
  canDiscount,
  locked = false,
  onOtherStores,
  onQuantity,
  onDiscount,
  onRemove,
}: {
  lines: CartLine[];
  /** From the priced sale, in the same order; empty while an amount is wrong. */
  lineTotals: string[];
  /** What each line sells at, one unit (list price, quantity step or typed). */
  prices?: string[];
  priceList?: PriceList;
  /** A wholesale sale where this seller may type a price by hand. */
  canTypePrice?: boolean;
  onPrice?: (variantId: string, typedPrice: string) => void;
  /** The promotion running on each line, if any. */
  promotions?: Array<RunningPromotion | null>;
  /** Lines below their lowest price. */
  below?: number[];
  /** On hand at this store, by variant. */
  available: Record<string, number>;
  /** The line just scanned, shown for a moment. */
  flash: string | null;
  canDiscount: boolean;
  /** The sale is done: what was sold, with nothing left to change. */
  locked?: boolean;
  /** Opens where else the item is, when this store has too few. */
  onOtherStores: (variantId: string) => void;
  onQuantity: (variantId: string, quantity: number) => void;
  onDiscount: (variantId: string, discount: string) => void;
  onRemove: (variantId: string) => void;
}) {
  const t = useTranslations('pos');
  const locale = useLocale();
  const money = (value: string) => formatMoney(value, locale);

  if (lines.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center px-6 py-16 text-center">
        <span className="flex size-12 items-center justify-center rounded-lg bg-surface-muted text-muted-foreground">
          <ScanBarcode className="size-6" aria-hidden />
        </span>
        <h2 className="mt-4 text-base font-semibold">{t('emptyTitle')}</h2>
        <p className="mt-1 max-w-xs text-muted-foreground">{t('emptyBody')}</p>
      </div>
    );
  }

  if (locked) {
    return (
      <table className="w-full">
        <thead className="sticky top-0 z-10 bg-surface-muted text-xs text-muted-foreground">
          <tr>
            <th className="px-4 py-2 text-left font-medium">{t('item')}</th>
            <th className="px-2 py-2 text-right font-medium">{t('price')}</th>
            <th className="px-2 py-2 text-right font-medium">{t('quantity')}</th>
            <th className="px-4 py-2 text-right font-medium">{t('lineTotal')}</th>
          </tr>
        </thead>
        <tbody className="text-muted-foreground">
          {lines.map((line, index) => (
            <tr key={line.variantId} className="border-t border-border">
              <td className="px-4 py-2.5">
                <span className="block text-foreground">{line.name}</span>
                <span className="block text-xs">{line.kind}</span>
              </td>
              <td className="px-2 py-2.5 text-right whitespace-nowrap tabular-nums">
                {money(prices[index] ?? line.unitPrice)}
              </td>
              <td className="px-2 py-2.5 text-right tabular-nums">
                {formatNumber(line.quantity, locale)}
              </td>
              <td className="px-4 py-2.5 text-right whitespace-nowrap text-foreground tabular-nums">
                {money(
                  lineTotals[index] ??
                    multiplyMoney(prices[index] ?? line.unitPrice, line.quantity),
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  }

  return (
    <table className="w-full">
      <thead className="sticky top-0 z-10 bg-surface-muted text-xs text-muted-foreground max-md:sr-only">
        <tr>
          <th className="px-4 py-2 text-left font-medium">{t('item')}</th>
          <th className="px-2 py-2 text-right font-medium">{t('price')}</th>
          <th className="px-2 py-2 text-center font-medium">{t('quantity')}</th>
          {canDiscount ? (
            <th className="px-2 py-2 text-right font-medium">{t('lineDiscount')}</th>
          ) : null}
          <th className="px-2 py-2 text-right font-medium">{t('lineTotal')}</th>
          <th className="w-0 py-2 pr-3" />
        </tr>
      </thead>
      <tbody>
        {lines.map((line, index) => {
          const label = [line.name, line.kind].filter(Boolean).join(' · ');
          const here = available[line.variantId];
          const short = here !== undefined && line.quantity > here;
          const discountBad = moneyOf(line.discount) === null;
          const price = prices[index] ?? line.unitPrice;
          const listPrice = listPriceOf(line, priceList);
          const typed = (line.typedPrice ?? '').trim();
          const typedBad = typed !== '' && readAmount(typed) === null;
          const tiers = priceList === 'WHOLESALE' ? (line.tiers ?? []) : [];
          const step = tierReached(tiers, line.quantity);
          const next = nextTier(tiers, line.quantity);
          return (
            <tr
              key={line.variantId}
              className={cn(
                'border-t border-border transition-colors duration-200 ease-standard first:border-t-0',
                // On a phone each item is two short lines instead of six columns.
                'max-md:grid max-md:grid-cols-cart-item max-md:items-center max-md:gap-y-2 max-md:py-3',
                flash === line.variantId && 'bg-info-subtle',
              )}
            >
              <td className="px-4 py-2.5 align-middle max-md:col-span-2 max-md:py-0">
                <span className="block font-medium">{line.name}</span>
                <span className="block text-xs text-muted-foreground">
                  {line.kind || t('item')}{' '}
                  <span lang="en" className="whitespace-nowrap tabular-nums">
                    {line.sku}
                  </span>
                </span>
                {step || next ? (
                  <span className="mt-0.5 block text-xs text-muted-foreground tabular-nums">
                    {step
                      ? t('tierReached', { count: formatNumber(step.minQuantity, locale) })
                      : null}
                    {step && next ? ' · ' : null}
                    {next
                      ? t('tierNext', {
                          count: formatNumber(next.minQuantity - line.quantity, locale),
                          price: money(next.price),
                        })
                      : null}
                  </span>
                ) : null}
                {promotions[index] ? (
                  <span className="mt-0.5 block text-xs font-medium text-success">
                    {t('promotion', {
                      name: promotions[index]?.name ?? '',
                      percent: Number(promotions[index]?.percent ?? 0),
                    })}
                  </span>
                ) : null}
                {below.includes(index) ? (
                  <span className="mt-0.5 block text-xs font-medium text-danger">
                    {t('belowFloor')}
                  </span>
                ) : null}
                {here !== undefined ? (
                  <span
                    className={cn(
                      'mt-0.5 block text-xs tabular-nums',
                      short ? 'font-medium text-danger' : 'text-muted-foreground',
                    )}
                  >
                    {short
                      ? t('onlyHere', { count: formatNumber(here, locale) })
                      : t('inStock', { count: formatNumber(here, locale) })}
                    {short ? (
                      <button
                        type="button"
                        onClick={() => onOtherStores(line.variantId)}
                        className="ml-2 rounded-sm font-medium text-link transition-colors duration-150 hover:underline"
                      >
                        {t('otherStores')}
                      </button>
                    ) : null}
                  </span>
                ) : null}
              </td>
              <td className="px-2 py-2.5 text-right align-middle whitespace-nowrap tabular-nums max-md:order-2 max-md:py-0 max-md:pl-4 max-md:text-left">
                {canTypePrice && onPrice ? (
                  <>
                    <Input
                      inputMode="decimal"
                      value={line.typedPrice ?? ''}
                      placeholder={String(Number(listPrice))}
                      onChange={(event) => onPrice(line.variantId, event.target.value)}
                      aria-label={t('priceOf', { name: label })}
                      aria-invalid={typedBad || undefined}
                      className="ml-auto h-10 w-24 max-md:ml-0 text-right tabular-nums"
                    />
                    {typed !== '' && !typedBad && price !== listPrice ? (
                      <span className="mt-0.5 block text-xs text-muted-foreground">
                        {t('listWas', { price: money(listPrice) })}
                      </span>
                    ) : null}
                  </>
                ) : (
                  money(price)
                )}
              </td>
              <td className="px-2 py-2.5 align-middle max-md:order-4 max-md:py-0 max-md:pl-4">
                <div className="mx-auto flex max-md:mx-0 w-max items-center rounded-md border border-border-strong">
                  <button
                    type="button"
                    aria-label={`${t('less')}: ${label}`}
                    disabled={line.quantity <= 1}
                    onClick={() => onQuantity(line.variantId, line.quantity - 1)}
                    className="flex size-10 items-center justify-center rounded-l-md text-muted-foreground transition-colors duration-150 ease-standard hover:bg-surface-hover hover:text-foreground disabled:opacity-40"
                  >
                    <Minus className="size-4" aria-hidden />
                  </button>
                  <QuantityBox
                    key={line.quantity}
                    quantity={line.quantity}
                    label={t('quantityOf', { name: label })}
                    onChange={(quantity) => onQuantity(line.variantId, quantity)}
                  />
                  <button
                    type="button"
                    aria-label={`${t('more')}: ${label}`}
                    onClick={() => onQuantity(line.variantId, line.quantity + 1)}
                    className="flex size-10 items-center justify-center rounded-r-md text-muted-foreground transition-colors duration-150 ease-standard hover:bg-surface-hover hover:text-foreground"
                  >
                    <Plus className="size-4" aria-hidden />
                  </button>
                </div>
              </td>
              {canDiscount ? (
                <td className="px-2 py-2.5 text-right align-middle max-md:order-5 max-md:col-span-2 max-md:flex max-md:items-center max-md:justify-end max-md:gap-2 max-md:py-0 max-md:pr-4">
                  <span className="text-xs text-muted-foreground md:hidden" aria-hidden>
                    {t('discount')}
                  </span>
                  <Input
                    inputMode="decimal"
                    value={line.discount}
                    placeholder={formatNumber(0, locale)}
                    onChange={(event) => onDiscount(line.variantId, event.target.value)}
                    aria-label={t('discountOf', { name: label })}
                    aria-invalid={discountBad || undefined}
                    className="ml-auto h-10 w-20 max-md:ml-0 text-right tabular-nums"
                  />
                </td>
              ) : null}
              <td className="px-2 py-2.5 text-right align-middle font-medium whitespace-nowrap tabular-nums max-md:order-3 max-md:col-span-2 max-md:py-0 max-md:pr-4">
                {money(lineTotals[index] ?? multiplyMoney(price, line.quantity))}
              </td>
              <td className="py-2.5 pr-3 align-middle max-md:order-1 max-md:self-start max-md:py-0">
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-10"
                  aria-label={t('remove', { name: label })}
                  onClick={() => onRemove(line.variantId)}
                >
                  <X aria-hidden />
                </Button>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/**
 * The quantity as typed: it may be empty while the cashier types a new
 * number, and takes effect on Enter or on leaving the box. Bangla digits
 * count; anything that is not a whole number above zero puts the old one back.
 */
function QuantityBox({
  quantity,
  label,
  onChange,
}: {
  quantity: number;
  label: string;
  onChange: (quantity: number) => void;
}) {
  const locale = useLocale();
  const shown = formatNumber(quantity, locale);
  const [text, setText] = useState(shown);
  const commit = () => {
    const next = readCount(text);
    if (next !== null && next >= 1 && next !== quantity) {
      onChange(next);
    } else {
      setText(shown);
    }
  };
  return (
    <input
      inputMode="numeric"
      value={text}
      onFocus={(event) => event.target.select()}
      onChange={(event) => setText(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          commit();
        }
      }}
      aria-label={label}
      className="h-10 w-12 border-x border-border-strong bg-surface text-center tabular-nums outline-offset-0"
    />
  );
}
