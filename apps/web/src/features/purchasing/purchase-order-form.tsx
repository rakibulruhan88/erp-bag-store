'use client';

import {
  addMoney,
  multiplyMoney,
  variantLabel,
  type PurchaseOrder,
  type StockLocation,
  type VariantSearchHit,
  readCount,
  cleanAmount,
  readAmount,
} from '@bag-erp/shared';
import { X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { FormError } from '@/components/ui/form-error';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { VariantSearchBox } from '@/features/catalog/variant-search-box';
import { browserApi } from '@/lib/browser-api';
import { formatMoney } from '@/lib/format';
import { useLeaveGuard } from '@/lib/use-leave-guard';
import { explain } from './explain';
import type { RestockDraft } from './restock-table';

export interface SupplierChoice {
  id: string;
  code: string;
  name: string;
}

interface Line {
  variantId: string;
  name: string;
  kind: string;
  sku: string;
  quantity: string;
  unitPrice: string;
}

const priceOk = (text: string) => readAmount(text) !== null;
const quantityOf = (text: string) => {
  const value = readCount(text);
  return value !== null && value > 0 ? value : 0;
};

/** Drafts or places a purchase order; with `order`, changes that draft. */
export function PurchaseOrderForm({
  suppliers,
  locations,
  order,
  supplierId,
  draft,
}: {
  suppliers: SupplierChoice[];
  locations: StockLocation[];
  order?: PurchaseOrder;
  supplierId?: string;
  /** Start from the lines chosen on the To Restock page. */
  draft?: RestockDraft | null;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const [supplier, setSupplier] = useState(
    order?.supplier.id ?? supplierId ?? suppliers[0]?.id ?? '',
  );
  const [location, setLocation] = useState(order?.location.id ?? locations[0]?.id ?? '');
  const [expectedOn, setExpectedOn] = useState(order?.expectedOn ?? '');
  const [note, setNote] = useState(order?.note ?? '');
  const [lines, setLines] = useState<Line[]>(
    order?.lines.map((line) => ({
      variantId: line.variantId,
      name: line.productName,
      kind: line.variantLabel,
      sku: line.sku,
      quantity: String(line.quantity),
      unitPrice: line.unitPrice ?? '',
    })) ??
      draft?.lines ??
      [],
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
              unitPrice: '',
            },
          ],
    );
  }
  const change = (variantId: string, patch: Partial<Line>) =>
    setLines((list) =>
      list.map((line) => (line.variantId === variantId ? { ...line, ...patch } : line)),
    );

  const valid = lines.every((line) => quantityOf(line.quantity) > 0 && priceOk(line.unitPrice));
  const total = addMoney(
    ...lines
      .filter((line) => priceOk(line.unitPrice))
      .map((line) => multiplyMoney(cleanAmount(line.unitPrice), quantityOf(line.quantity))),
  );

  async function save(place: boolean) {
    if (!supplier || !location || lines.length === 0 || !valid) {
      setFailure(t('purchasing.orderIncomplete'));
      return;
    }
    const body = {
      supplierId: supplier,
      locationId: location,
      expectedOn: expectedOn || null,
      note: note.trim() || null,
      place,
      lines: lines.map((line) => ({
        variantId: line.variantId,
        quantity: quantityOf(line.quantity),
        unitPrice: cleanAmount(line.unitPrice),
      })),
    };
    setPending(true);
    setFailure(null);
    try {
      const { data, error } = order
        ? await browserApi.PUT('/api/v1/purchase-orders/{id}', {
            params: { path: { id: order.id } },
            body,
          })
        : await browserApi.POST('/api/v1/purchase-orders', { body });
      if (data) {
        router.push(`/purchases/orders/${data.id}`);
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
          <h2 className="text-sm font-semibold">{t('purchasing.itemsTitle')}</h2>
          <VariantSearchBox onPick={add} placeholder={t('purchasing.searchItems')} />
        </div>
        {lines.length === 0 ? (
          <p className="border-t border-border px-4 py-8 text-center text-muted-foreground">
            {t('purchasing.noLines')}
          </p>
        ) : (
          <Table>
            <TableHead>
              <Th>{t('stock.item')}</Th>
              <Th className="text-right">{t('purchasing.quantity')}</Th>
              <Th className="text-right">{t('purchasing.unitPrice')}</Th>
              <Th className="text-right">{t('purchasing.lineTotal')}</Th>
              <Th />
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
                    <Td className="text-right align-middle">
                      <Input
                        inputMode="numeric"
                        min={1}
                        value={line.quantity}
                        onChange={(event) =>
                          change(line.variantId, { quantity: event.target.value })
                        }
                        aria-label={t('purchasing.quantityOf', { name: label })}
                        className="ml-auto h-7 w-20 text-right tabular-nums"
                      />
                    </Td>
                    <Td className="text-right align-middle">
                      <Input
                        inputMode="decimal"
                        value={line.unitPrice}
                        onChange={(event) =>
                          change(line.variantId, { unitPrice: event.target.value })
                        }
                        aria-label={t('purchasing.priceOf', { name: label })}
                        aria-invalid={line.unitPrice !== '' && !priceOk(line.unitPrice)}
                        className="ml-auto h-7 w-24 text-right tabular-nums"
                      />
                    </Td>
                    <Td className="text-right align-middle tabular-nums">
                      {priceOk(line.unitPrice)
                        ? formatMoney(
                            multiplyMoney(cleanAmount(line.unitPrice), quantityOf(line.quantity)),
                            locale,
                          )
                        : '—'}
                    </Td>
                    <Td className="w-0 align-middle">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-7"
                        aria-label={t('purchasing.removeLine', { name: label })}
                        onClick={() =>
                          setLines((list) => list.filter((had) => had.variantId !== line.variantId))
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
      </Card>

      <div className="min-w-0 space-y-4">
        <Card className="space-y-3.5 p-4">
          {failure ? <FormError>{failure}</FormError> : null}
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
            <span className="block">{t('purchasing.deliverTo')}</span>
            <Select value={location} onChange={(event) => setLocation(event.target.value)}>
              {locations.map((place) => (
                <option key={place.id} value={place.id}>
                  {place.name}
                </option>
              ))}
            </Select>
          </label>
          <Field
            label={t('purchasing.expectedOn')}
            type="date"
            value={expectedOn}
            onChange={(event) => setExpectedOn(event.target.value)}
          />
          <label className="block space-y-1">
            <span className="block">{t('purchasing.note')}</span>
            <Textarea
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={500}
              rows={2}
            />
          </label>
        </Card>
        <Card className="space-y-3 p-4">
          <div className="flex justify-between font-semibold">
            <span>{t('purchasing.total')}</span>
            <span className="tabular-nums">{formatMoney(total, locale)}</span>
          </div>
          <Button
            variant="primary"
            className="w-full"
            onClick={() => void save(true)}
            disabled={pending}
          >
            {t('purchasing.placeOrder')}
          </Button>
          <Button className="w-full" onClick={() => void save(false)} disabled={pending}>
            {t('purchasing.saveDraft')}
          </Button>
        </Card>
      </div>
    </div>
  );
}
