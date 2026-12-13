'use client';

import {
  cleanAmount,
  toLatinDigits,
  REQUESTABLE_REASONS,
  unitCostSchema,
  variantLabel,
  type StockLocation,
  type VariantSearchHit,
} from '@bag-erp/shared';
import { X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ConfirmButton } from '@/components/ui/confirm-button';
import { FormError } from '@/components/ui/form-error';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { VariantSearchBox } from '@/features/catalog/variant-search-box';
import { errorKeyOf, type ErrorKey } from '@/lib/api-error';
import { browserApi } from '@/lib/browser-api';
import { cn } from '@/lib/cn';
import { formatNumber } from '@/lib/format';
import { useLeaveGuard } from '@/lib/use-leave-guard';

interface Line {
  variantId: string;
  name: string;
  kind: string;
  sku: string;
  /** Quantity at each location, by location id. */
  onHand: Record<string, number>;
  quantity: string;
  unitCost: string;
}

type Reason = (typeof REQUESTABLE_REASONS)[number];

/** Which way a reason moves stock: found goods come in, damaged or lost ones go out. */
const DIRECTION: Record<Reason, 1 | -1 | 0> = {
  DAMAGED: -1,
  LOST: -1,
  FOUND: 1,
  COUNT_CORRECTION: 0,
  OTHER: 0,
};
const reasonOf = (value: string): Reason =>
  REQUESTABLE_REASONS.find((reason) => reason === value) ?? 'OTHER';
/** The typed change as a whole number (Bangla digits too), or `null`. */
const changeOf = (text: string): number | null => {
  const cleaned = toLatinDigits(text).trim();
  return /^[-−]?\d+$/.test(cleaned) ? Number(cleaned.replace('−', '-')) : null;
};

/**
 * The form for changing stock by hand: either a request for an adjustment
 * (any sign, with a reason, applied on approval) or opening stock (only
 * additions, with their cost, applied at once). Items are scanned or searched
 * in; each line shows what the location holds now and what it would hold.
 */
export function StockDocumentForm({
  mode,
  locations,
}: {
  mode: 'adjust' | 'opening';
  /** The locations this person may do this at. */
  locations: StockLocation[];
}) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const [locationId, setLocationId] = useState(locations[0]?.id ?? '');
  const [reason, setReason] = useState<Reason>('DAMAGED');
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<Line[]>([]);
  const [failure, setFailure] = useState<{ key: ErrorKey; details: string[] } | null>(null);
  const [pending, setPending] = useState(false);
  // Anything typed or scanned here is lost on leaving, so leaving asks first.
  const [touched, setTouched] = useState(false);
  const leaveGuard = useLeaveGuard(touched && !pending);
  const opening = mode === 'opening';
  const n = (value: number) => formatNumber(value, locale);

  async function add(hit: VariantSearchHit) {
    if (lines.some((line) => line.variantId === hit.id)) {
      // Each scan of the same item is one more piece, the way the line already goes.
      setLines((list) =>
        list.map((line) => {
          if (line.variantId !== hit.id) {
            return line;
          }
          const current = line.quantity.trim() === '' ? 0 : changeOf(line.quantity);
          if (current === null) {
            return line;
          }
          const step = current < 0 || (current === 0 && DIRECTION[reason] < 0) ? -1 : 1;
          return { ...line, quantity: String(current + step) };
        }),
      );
      return;
    }
    const line: Line = {
      variantId: hit.id,
      name: hit.product.name,
      kind: variantLabel(hit),
      sku: hit.sku,
      onHand: {},
      quantity: opening || DIRECTION[reason] >= 0 ? '1' : '-1',
      unitCost: '',
    };
    setLines((list) => [...list, line]);
    // What the item holds now, at every location, for the "now" and "after" columns.
    const { data } = await browserApi.GET('/api/v1/inventory/products/{id}', {
      params: { path: { id: hit.product.id } },
    });
    const quantities =
      data?.variants.find((variant) => variant.variantId === hit.id)?.quantities ?? {};
    setLines((list) =>
      list.map((item) => (item.variantId === hit.id ? { ...item, onHand: quantities } : item)),
    );
  }

  const patch = (variantId: string, change: Partial<Line>) =>
    setLines((list) =>
      list.map((line) => (line.variantId === variantId ? { ...line, ...change } : line)),
    );

  function problem(): ErrorKey | null {
    if (lines.length === 0) {
      return 'LINES_REQUIRED';
    }
    for (const line of lines) {
      const quantity = changeOf(line.quantity);
      if (quantity === null || quantity === 0 || (opening && quantity < 0)) {
        return 'INVALID_QUANTITY';
      }
      if (
        opening &&
        line.unitCost.trim() &&
        !unitCostSchema.safeParse(cleanAmount(line.unitCost)).success
      ) {
        return 'INVALID_COST';
      }
    }
    return null;
  }

  async function send(): Promise<string | void> {
    const found = problem();
    if (found) {
      setFailure({ key: found, details: [] });
      return t(`errors.${found}`);
    }
    // Taking away more than the place holds would only be refused at approval.
    const short = opening
      ? []
      : lines.filter((line) => (line.onHand[locationId] ?? 0) + (changeOf(line.quantity) ?? 0) < 0);
    if (short.length > 0) {
      const names = short.map((line) => [line.name, line.kind].filter(Boolean).join(' · '));
      setFailure({ key: 'INSUFFICIENT_STOCK', details: names });
      return t('errors.INSUFFICIENT_STOCK');
    }
    setPending(true);
    setFailure(null);
    try {
      const response = opening
        ? await browserApi.POST('/api/v1/inventory/opening', {
            body: {
              locationId,
              note: note.trim() || null,
              lines: lines.map((line) => ({
                variantId: line.variantId,
                quantity: changeOf(line.quantity) ?? 0,
                unitCost: cleanAmount(line.unitCost) || null,
              })),
            },
          })
        : await browserApi.POST('/api/v1/inventory/adjustments', {
            body: {
              locationId,
              reason,
              note: note.trim() || null,
              lines: lines.map((line) => ({
                variantId: line.variantId,
                quantity: changeOf(line.quantity) ?? 0,
              })),
            },
          });
      if (response.data) {
        router.push(`/inventory/adjustments/${response.data.id}`);
        router.refresh();
        return;
      }
      const key = errorKeyOf(response.error);
      const details = (response.error as { details?: string[] } | undefined)?.details ?? [];
      setFailure({ key, details });
      setPending(false);
      return t(`errors.${key}`);
    } catch {
      setFailure({ key: 'UNEXPECTED', details: [] });
      setPending(false);
      return t('errors.UNEXPECTED');
    }
  }

  const units = lines.reduce((sum, line) => sum + (Number(line.quantity) || 0), 0);

  return (
    <div
      className="space-y-4"
      onInput={() => {
        if (!touched) {
          setTimeout(() => setTouched(true), 0);
        }
      }}
    >
      {leaveGuard}
      {failure ? (
        <FormError>
          {t(`errors.${failure.key}`)}
          {failure.details.length > 0 ? (
            <span className="mt-1 block tabular-nums text-xs">{failure.details.join(' · ')}</span>
          ) : null}
        </FormError>
      ) : null}

      <div className="grid items-start gap-4 lg:grid-cols-main-aside">
        <Card className="min-w-0 overflow-hidden">
          <div className="space-y-2 p-4 pb-3">
            <h2 className="text-sm font-semibold">{t('adjustments.itemsTitle')}</h2>
            <VariantSearchBox
              onPick={(hit) => void add(hit)}
              placeholder={t('adjustments.searchPlaceholder')}
              autoFocus
            />
            {opening ? null : (
              <p className="text-xs text-muted-foreground">{t('adjustments.changeHint')}</p>
            )}
          </div>
          {lines.length === 0 ? (
            <p className="border-t border-border px-4 py-8 text-center text-muted-foreground">
              {t('adjustments.noLines')}
            </p>
          ) : (
            <Table>
              <TableHead>
                <Th>{t('stock.item')}</Th>
                <Th className="text-right">{t('adjustments.nowAt')}</Th>
                <Th className="text-right">
                  {opening ? t('opening.quantity') : t('adjustments.change')}
                </Th>
                {opening ? <Th className="text-right">{t('opening.unitCost')}</Th> : null}
                <Th className="text-right">{t('adjustments.afterChange')}</Th>
                <Th />
              </TableHead>
              <tbody>
                {lines.map((line) => {
                  const now = line.onHand[locationId] ?? 0;
                  const change = changeOf(line.quantity) ?? 0;
                  const after = now + change;
                  const label = [line.name, line.kind].filter(Boolean).join(' · ');
                  return (
                    <Tr key={line.variantId}>
                      <Td className="align-middle">
                        <span className="block">{line.name}</span>
                        <span className="block text-xs text-muted-foreground">
                          {line.kind || t('stock.single')} ·{' '}
                          <span lang="en" className="whitespace-nowrap tabular-nums">
                            {line.sku}
                          </span>
                        </span>
                      </Td>
                      <Td className="text-right align-middle tabular-nums">{n(now)}</Td>
                      <Td className="text-right align-middle">
                        <Input
                          inputMode="numeric"
                          value={line.quantity}
                          onChange={(event) =>
                            patch(line.variantId, { quantity: event.target.value })
                          }
                          aria-label={
                            opening
                              ? t('opening.quantityOf', { name: label })
                              : t('adjustments.changeOf', { name: label })
                          }
                          className="ml-auto h-7 w-20 text-right tabular-nums"
                        />
                      </Td>
                      {opening ? (
                        <Td className="text-right align-middle">
                          <Input
                            inputMode="decimal"
                            value={line.unitCost}
                            onChange={(event) =>
                              patch(line.variantId, { unitCost: event.target.value })
                            }
                            aria-label={t('opening.unitCostOf', { name: label })}
                            className="ml-auto h-7 w-24 text-right tabular-nums"
                          />
                        </Td>
                      ) : null}
                      <Td
                        className={cn(
                          'text-right align-middle font-medium tabular-nums',
                          after < 0 && 'text-danger',
                        )}
                      >
                        {n(after)}
                      </Td>
                      <Td className="w-0 align-middle">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-7"
                          aria-label={t('adjustments.remove', { name: label })}
                          onClick={() =>
                            setLines((list) =>
                              list.filter((item) => item.variantId !== line.variantId),
                            )
                          }
                        >
                          <X aria-hidden />
                        </Button>
                      </Td>
                    </Tr>
                  );
                })}
              </tbody>
            </Table>
          )}
          {opening && lines.length > 0 ? (
            <p className="border-t border-border px-4 py-2.5 text-xs text-muted-foreground">
              {t('opening.unitCostHint')}
            </p>
          ) : null}
        </Card>

        <div className="min-w-0 space-y-4">
          <Card className="space-y-3.5 p-4">
            <h2 className="text-sm font-semibold">{t('adjustments.detailsTitle')}</h2>
            <label className="block space-y-1">
              <span className="block">{t('stock.location')}</span>
              <Select value={locationId} onChange={(event) => setLocationId(event.target.value)}>
                {locations.map((location) => (
                  <option key={location.id} value={location.id}>
                    {location.name} ({location.code})
                  </option>
                ))}
              </Select>
            </label>
            {opening ? null : (
              <label className="block space-y-1">
                <span className="block">{t('adjustments.reason')}</span>
                <Select
                  value={reason}
                  onChange={(event) => {
                    const next = reasonOf(event.target.value);
                    // Choosing "Found" after scanning turns the lines into additions, and the other way.
                    if (DIRECTION[next] !== 0 && DIRECTION[next] !== DIRECTION[reason]) {
                      setLines((list) =>
                        list.map((line) => {
                          const value = changeOf(line.quantity);
                          return value === null
                            ? line
                            : { ...line, quantity: String(Math.abs(value) * DIRECTION[next]) };
                        }),
                      );
                    }
                    setReason(next);
                  }}
                >
                  {REQUESTABLE_REASONS.map((value) => (
                    <option key={value} value={value}>
                      {t(`adjustments.reasons.${value}`)}
                    </option>
                  ))}
                </Select>
              </label>
            )}
            <label className="block space-y-1">
              <span className="block">{t('adjustments.note')}</span>
              <Textarea
                value={note}
                onChange={(event) => setNote(event.target.value)}
                maxLength={500}
                rows={3}
              />
            </label>
          </Card>

          <Card className="p-4">
            {opening ? (
              <ConfirmButton
                variant="primary"
                className="w-full"
                label={t('opening.submit')}
                title={t('opening.confirmTitle')}
                description={t('opening.confirmBody', { count: n(lines.length), units: n(units) })}
                onConfirm={send}
              />
            ) : (
              <Button
                variant="primary"
                className="w-full"
                onClick={() => void send()}
                disabled={pending}
              >
                {pending ? t('adjustments.submitting') : t('adjustments.submit')}
              </Button>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
