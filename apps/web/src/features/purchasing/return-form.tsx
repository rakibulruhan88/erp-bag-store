'use client';

import {
  variantLabel,
  type GoodsReceipt,
  type StockLocation,
  type VariantSearchHit,
  readCount,
} from '@bag-erp/shared';
import { X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormError } from '@/components/ui/form-error';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { VariantSearchBox } from '@/features/catalog/variant-search-box';
import { browserApi } from '@/lib/browser-api';
import { formatNumber } from '@/lib/format';
import { useLeaveGuard } from '@/lib/use-leave-guard';
import { explain } from './explain';
import type { SupplierChoice } from './purchase-order-form';

interface Line {
  variantId: string;
  name: string;
  kind: string;
  sku: string;
  quantity: string;
  /** Still returnable against the receipt; `null` without one. */
  most: number | null;
}

const quantityOf = (text: string) => {
  const value = readCount(text);
  return value !== null && value > 0 ? value : 0;
};

/**
 * Sends goods back to a supplier. Against a receipt, pick how many of what
 * came; without one, any item. No prices are typed: the API credits each at
 * what it cost.
 */
export function ReturnForm({
  receipt,
  suppliers,
  locations,
}: {
  receipt: GoodsReceipt | null;
  suppliers: SupplierChoice[];
  locations: StockLocation[];
}) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const [supplier, setSupplier] = useState(receipt?.supplier.id ?? suppliers[0]?.id ?? '');
  const [location, setLocation] = useState(receipt?.location.id ?? locations[0]?.id ?? '');
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<Line[]>(
    receipt?.lines
      .filter((line) => line.quantity > line.returned)
      .map((line) => ({
        variantId: line.variantId,
        name: line.productName,
        kind: line.variantLabel,
        sku: line.sku,
        quantity: '0',
        most: line.quantity - line.returned,
      })) ?? [],
  );
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  // Anything typed or scanned here is lost on leaving, so leaving asks first.
  const [touched, setTouched] = useState(false);
  const leaveGuard = useLeaveGuard(touched && !pending);

  function add(hit: VariantSearchHit) {
    setLines((list) =>
      list.some((line) => line.variantId === hit.id)
        ? list.map((line) =>
            line.variantId === hit.id
              ? { ...line, quantity: String(quantityOf(line.quantity) + 1) }
              : line,
          )
        : [
            ...list,
            {
              variantId: hit.id,
              name: hit.product.name,
              kind: variantLabel(hit),
              sku: hit.sku,
              quantity: '1',
              most: null,
            },
          ],
    );
  }

  async function submit() {
    const chosen = lines.filter((line) => quantityOf(line.quantity) > 0);
    if (!supplier || !location || chosen.length === 0) {
      setFailure(t('purchasing.returnIncomplete'));
      return;
    }
    if (chosen.some((line) => line.most !== null && quantityOf(line.quantity) > line.most)) {
      setFailure(t('errors.OVER_RETURNED'));
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      const { data, error } = await browserApi.POST('/api/v1/purchase-returns', {
        body: {
          supplierId: supplier,
          locationId: location,
          receiptId: receipt?.id ?? null,
          note: note.trim() || null,
          lines: chosen.map((line) => ({
            variantId: line.variantId,
            quantity: quantityOf(line.quantity),
          })),
        },
      });
      if (data) {
        router.push(`/purchases/returns/${data.id}`);
        router.refresh();
        return;
      }
      setFailure(explain(t, error));
    } catch {
      setFailure(t('errors.UNEXPECTED'));
    }
    setPending(false);
  }

  return (
    <div
      className="grid items-start gap-4 lg:grid-cols-main-aside"
      onInput={() => {
        if (!touched) {
          setTimeout(() => setTouched(true), 0);
        }
      }}
    >
      {leaveGuard}
      <Card className="min-w-0 overflow-hidden">
        <div className="space-y-2 p-4 pb-3">
          <h2 className="text-sm font-semibold">
            {receipt
              ? t('purchasing.returningFrom', { number: receipt.number })
              : t('purchasing.itemsTitle')}
          </h2>
          {receipt ? (
            <p className="text-muted-foreground">{t('purchasing.returnFromReceiptHint')}</p>
          ) : (
            <>
              <VariantSearchBox onPick={add} placeholder={t('purchasing.searchItems')} autoFocus />
              <p className="text-xs text-muted-foreground">{t('purchasing.returnAtAverageHint')}</p>
            </>
          )}
        </div>
        {lines.length === 0 ? (
          <p className="border-t border-border px-4 py-8 text-center text-muted-foreground">
            {receipt ? t('purchasing.nothingToReturn') : t('purchasing.noLines')}
          </p>
        ) : (
          <Table>
            <TableHead>
              <Th>{t('stock.item')}</Th>
              {receipt ? <Th className="text-right">{t('purchasing.returnable')}</Th> : null}
              <Th className="text-right">{t('purchasing.returnNow')}</Th>
              {receipt ? null : <Th />}
            </TableHead>
            <tbody>
              {lines.map((line) => {
                const label = [line.name, line.kind].filter(Boolean).join(' · ');
                return (
                  <Tr key={line.variantId}>
                    <Td className="min-w-44 align-middle">
                      {line.name}
                      <span className="block text-xs text-muted-foreground">
                        {line.kind || t('stock.single')} ·{' '}
                        <span lang="en" className="whitespace-nowrap tabular-nums">
                          {line.sku}
                        </span>
                      </span>
                    </Td>
                    {receipt ? (
                      <Td className="text-right align-middle tabular-nums">
                        {formatNumber(line.most ?? 0, locale)}
                      </Td>
                    ) : null}
                    <Td className="text-right align-middle">
                      <Input
                        inputMode="numeric"
                        min={0}
                        max={line.most ?? undefined}
                        value={line.quantity}
                        onChange={(event) =>
                          setLines((list) =>
                            list.map((had) =>
                              had.variantId === line.variantId
                                ? { ...had, quantity: event.target.value }
                                : had,
                            ),
                          )
                        }
                        aria-label={t('purchasing.quantityOf', { name: label })}
                        className="ml-auto h-7 w-20 text-right tabular-nums"
                      />
                    </Td>
                    {receipt ? null : (
                      <Td className="w-0 align-middle">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-7"
                          aria-label={t('purchasing.removeLine', { name: label })}
                          onClick={() =>
                            setLines((list) =>
                              list.filter((had) => had.variantId !== line.variantId),
                            )
                          }
                        >
                          <X aria-hidden />
                        </Button>
                      </Td>
                    )}
                  </Tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>

      <div className="min-w-0 space-y-4">
        <Card className="space-y-3.5 p-4">
          {failure ? <FormError>{failure}</FormError> : null}
          {receipt ? (
            <dl className="space-y-1">
              <dt className="text-xs text-muted-foreground">{t('purchasing.supplier')}</dt>
              <dd>{receipt.supplier.name}</dd>
              <dt className="text-xs text-muted-foreground">{t('purchasing.returnFrom')}</dt>
              <dd>{receipt.location.name}</dd>
            </dl>
          ) : (
            <>
              <label className="block space-y-1">
                <span className="block">{t('purchasing.supplier')}</span>
                <Select value={supplier} onChange={(event) => setSupplier(event.target.value)}>
                  {suppliers.map((choice) => (
                    <option key={choice.id} value={choice.id}>
                      {choice.name} ({choice.code})
                    </option>
                  ))}
                </Select>
              </label>
              <label className="block space-y-1">
                <span className="block">{t('purchasing.returnFrom')}</span>
                <Select value={location} onChange={(event) => setLocation(event.target.value)}>
                  {locations.map((place) => (
                    <option key={place.id} value={place.id}>
                      {place.name}
                    </option>
                  ))}
                </Select>
              </label>
            </>
          )}
          <label className="block space-y-1">
            <span className="block">{t('purchasing.returnWhy')}</span>
            <Textarea
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={500}
              rows={2}
            />
          </label>
        </Card>
        <Button
          variant="primary"
          className="w-full"
          onClick={() => void submit()}
          disabled={pending}
        >
          {pending ? t('common.saving') : t('purchasing.returnGoods')}
        </Button>
      </div>
    </div>
  );
}
