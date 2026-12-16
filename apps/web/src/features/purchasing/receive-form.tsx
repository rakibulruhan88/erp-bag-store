'use client';

import {
  addMoney,
  compareMoney,
  moneySchema,
  multiplyMoney,
  PAYMENT_METHODS,
  subtractMoney,
  variantLabel,
  type PaymentMethod,
  type PurchaseOrder,
  type StockLocation,
  type VariantSearchHit,
  readCount,
  cleanAmount,
  shopToday,
} from '@bag-erp/shared';
import { X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Field } from '@/components/ui/field';
import { FormError } from '@/components/ui/form-error';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { VariantSearchBox } from '@/features/catalog/variant-search-box';
import { browserApi } from '@/lib/browser-api';
import { formatMoney, formatNumber } from '@/lib/format';
import { useLeaveGuard } from '@/lib/use-leave-guard';
import { explain } from './explain';
import type { SupplierChoice } from './purchase-order-form';

interface Line {
  variantId: string;
  name: string;
  kind: string;
  sku: string;
  quantity: string;
  unitPrice: string;
  /** Still due on the order; `null` without one. */
  due: number | null;
}

const clean = (text: string) => cleanAmount(text);
const priceOk = (text: string) => moneySchema.safeParse(clean(text)).success;
const quantityOf = (text: string) => {
  const value = readCount(text);
  return value !== null && value > 0 ? value : 0;
};
/** Today in the shop's calendar, not UTC: after midnight in Dhaka, UTC is still yesterday. */
const today = () => shopToday();

/**
 * Receives goods: against an order (count what came; prices are the order's)
 * or directly with the supplier's prices. Those who see costs add the bill's
 * discount and transport; those who pay suppliers can pay part of it now.
 */
export function ReceiveForm({
  order,
  suppliers,
  locations,
  seesCost,
  canPay,
}: {
  order: PurchaseOrder | null;
  suppliers: SupplierChoice[];
  locations: StockLocation[];
  seesCost: boolean;
  canPay: boolean;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const [supplier, setSupplier] = useState(order?.supplier.id ?? suppliers[0]?.id ?? '');
  const [location, setLocation] = useState(order?.location.id ?? locations[0]?.id ?? '');
  const [billNo, setBillNo] = useState('');
  const [billDate, setBillDate] = useState(today());
  const [note, setNote] = useState('');
  const [discount, setDiscount] = useState('');
  const [transport, setTransport] = useState('');
  const [paying, setPaying] = useState(false);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('CASH');
  const [payReference, setPayReference] = useState('');
  const [lines, setLines] = useState<Line[]>(
    order?.lines
      .filter((line) => line.received < line.quantity)
      .map((line) => ({
        variantId: line.variantId,
        name: line.productName,
        kind: line.variantLabel,
        sku: line.sku,
        // Left empty: what arrived is counted, not assumed.
        quantity: '',
        unitPrice: line.unitPrice ?? '',
        due: line.quantity - line.received,
      })) ?? [],
  );
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  // Anything typed or scanned here is lost on leaving, so leaving asks first.
  const [touched, setTouched] = useState(false);
  const leaveGuard = useLeaveGuard(touched && !pending);
  const n = (value: number) => formatNumber(value, locale);
  const money = (value: string) => formatMoney(value, locale);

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
              due: null,
            },
          ],
    );
  }
  const change = (variantId: string, patch: Partial<Line>) =>
    setLines((list) =>
      list.map((line) => (line.variantId === variantId ? { ...line, ...patch } : line)),
    );

  const received = lines.filter((line) => quantityOf(line.quantity) > 0);
  const subtotal = addMoney(
    ...received
      .filter((line) => priceOk(line.unitPrice))
      .map((line) => multiplyMoney(clean(line.unitPrice), quantityOf(line.quantity))),
  );
  const discountValue = priceOk(discount) ? clean(discount) : '0';
  const transportValue = priceOk(transport) ? clean(transport) : '0';
  const total = addMoney(subtractMoney(subtotal, discountValue), transportValue);

  async function submit() {
    const pricesMissing = !order && received.some((line) => !priceOk(line.unitPrice));
    const tooMany = received.some(
      (line) => line.due !== null && quantityOf(line.quantity) > line.due,
    );
    if (!supplier || !location || received.length === 0 || pricesMissing) {
      setFailure(t('purchasing.receiveIncomplete'));
      return;
    }
    if (tooMany) {
      setFailure(t('errors.OVER_RECEIVED'));
      return;
    }
    // Never save a discount, transport or payment that could not be read as 0.
    const unreadable = [
      discount.trim() !== '' && !priceOk(discount) ? t('purchasing.discount') : null,
      transport.trim() !== '' && !priceOk(transport) ? t('purchasing.transport') : null,
      paying && !priceOk(payAmount) ? t('purchasing.payNowAmount') : null,
    ].filter((name): name is string => name !== null);
    if (unreadable.length > 0) {
      setFailure(t('purchasing.amountUnreadable', { fields: unreadable.join(', ') }));
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      const { data, error } = await browserApi.POST('/api/v1/goods-receipts', {
        body: {
          supplierId: supplier,
          locationId: location,
          orderId: order?.id ?? null,
          supplierBillNo: billNo.trim() || null,
          billDate,
          note: note.trim() || null,
          discount: discountValue,
          transportCost: transportValue,
          payNow: paying
            ? {
                amount: clean(payAmount),
                method: payMethod,
                reference: payReference.trim() || null,
              }
            : null,
          lines: received.map((line) => ({
            variantId: line.variantId,
            quantity: quantityOf(line.quantity),
            unitPrice: order ? null : clean(line.unitPrice),
          })),
        },
      });
      if (data) {
        router.push(`/purchases/receipts/${data.id}`);
        router.refresh();
        return;
      }
      setFailure(explain(t, error));
    } catch {
      setFailure(t('errors.UNEXPECTED'));
    }
    setPending(false);
  }

  const showPrices = seesCost;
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
            {order
              ? t('purchasing.receivingOrder', { number: order.number })
              : t('purchasing.itemsTitle')}
          </h2>
          {order ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-muted-foreground">{t('purchasing.receivingOrderHint')}</p>
              {lines.length > 0 ? (
                <Button
                  size="sm"
                  onClick={() =>
                    setLines((list) =>
                      list.map((line) => ({ ...line, quantity: String(line.due ?? 0) })),
                    )
                  }
                >
                  {t('purchasing.allArrived')}
                </Button>
              ) : null}
            </div>
          ) : (
            <VariantSearchBox onPick={add} placeholder={t('purchasing.searchItems')} autoFocus />
          )}
        </div>
        {lines.length === 0 ? (
          <p className="border-t border-border px-4 py-8 text-center text-muted-foreground">
            {order ? t('purchasing.nothingDue') : t('purchasing.noLines')}
          </p>
        ) : (
          <Table>
            <TableHead>
              <Th>{t('stock.item')}</Th>
              {order ? <Th className="text-right">{t('purchasing.stillDue')}</Th> : null}
              <Th className="text-right">{t('purchasing.receivedNow')}</Th>
              {showPrices ? <Th className="text-right">{t('purchasing.priceOfOne')}</Th> : null}
              {showPrices ? <Th className="text-right">{t('purchasing.lineTotal')}</Th> : null}
              {!order ? <Th /> : null}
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
                    {order ? (
                      <Td className="text-right align-middle tabular-nums">{n(line.due ?? 0)}</Td>
                    ) : null}
                    <Td className="text-right align-middle">
                      <Input
                        inputMode="numeric"
                        min={0}
                        max={line.due ?? undefined}
                        value={line.quantity}
                        onChange={(event) =>
                          change(line.variantId, { quantity: event.target.value })
                        }
                        aria-label={t('purchasing.quantityOf', { name: label })}
                        className="ml-auto h-7 w-20 text-right tabular-nums"
                      />
                    </Td>
                    {showPrices ? (
                      <Td className="text-right align-middle">
                        {order ? (
                          <span className="tabular-nums">
                            {line.unitPrice ? money(line.unitPrice) : '—'}
                          </span>
                        ) : (
                          <Input
                            inputMode="decimal"
                            value={line.unitPrice}
                            onChange={(event) =>
                              change(line.variantId, { unitPrice: event.target.value })
                            }
                            aria-label={t('purchasing.priceOf', { name: label })}
                            aria-invalid={line.unitPrice.trim() !== '' && !priceOk(line.unitPrice)}
                            className="ml-auto h-7 w-24 text-right tabular-nums"
                          />
                        )}
                      </Td>
                    ) : null}
                    {showPrices ? (
                      <Td className="text-right align-middle whitespace-nowrap text-muted-foreground tabular-nums">
                        {priceOk(line.unitPrice) && quantityOf(line.quantity) > 0
                          ? money(multiplyMoney(clean(line.unitPrice), quantityOf(line.quantity)))
                          : '—'}
                      </Td>
                    ) : null}
                    {!order ? (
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
                    ) : null}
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
          {order ? (
            <dl className="space-y-1">
              <dt className="text-xs text-muted-foreground">{t('purchasing.supplier')}</dt>
              <dd>{order.supplier.name}</dd>
              <dt className="text-xs text-muted-foreground">{t('purchasing.deliverTo')}</dt>
              <dd>{order.location.name}</dd>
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
                <span className="block">{t('purchasing.receivedAt')}</span>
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
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            <Field
              label={t('purchasing.billNo')}
              value={billNo}
              onChange={(event) => setBillNo(event.target.value)}
              maxLength={60}
            />
            <Field
              label={t('purchasing.billDate')}
              type="date"
              value={billDate}
              max={today()}
              onChange={(event) => setBillDate(event.target.value)}
            />
          </div>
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

        {seesCost ? (
          <Card className="space-y-3 p-4">
            <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
              <Field
                label={t('purchasing.discountTaka')}
                inputMode="decimal"
                aria-invalid={discount.trim() !== '' && !priceOk(discount)}
                value={discount}
                onChange={(event) => setDiscount(event.target.value)}
              />
              <Field
                label={t('purchasing.transport')}
                inputMode="decimal"
                aria-invalid={transport.trim() !== '' && !priceOk(transport)}
                value={transport}
                onChange={(event) => setTransport(event.target.value)}
              />
            </div>
            <p className="text-xs text-muted-foreground">{t('purchasing.sharedHint')}</p>
            <dl className="divide-y divide-border">
              <Row term={t('purchasing.subtotal')} value={money(subtotal)} />
              <Row term={t('purchasing.total')} value={money(total)} strong />
            </dl>
            {compareMoney(discountValue, subtotal) > 0 ? (
              <p className="text-xs text-danger">{t('errors.DISCOUNT_TOO_LARGE')}</p>
            ) : null}
          </Card>
        ) : null}

        {canPay && seesCost ? (
          <Card className="space-y-3 p-4">
            <Checkbox
              label={t('purchasing.payNow')}
              checked={paying}
              onChange={(event) => {
                setPaying(event.target.checked);
                if (event.target.checked && !payAmount) {
                  setPayAmount(total.startsWith('-') ? '' : total);
                }
              }}
            />
            {paying ? (
              <div className="grid gap-3.5">
                <Field
                  label={t('purchasing.payNowAmount')}
                  inputMode="decimal"
                  aria-invalid={!priceOk(payAmount)}
                  value={payAmount}
                  onChange={(event) => setPayAmount(event.target.value)}
                />
                <label className="block space-y-1">
                  <span className="block">{t('purchasing.method')}</span>
                  <Select
                    value={payMethod}
                    onChange={(event) => setPayMethod(event.target.value as PaymentMethod)}
                  >
                    {PAYMENT_METHODS.map((method) => (
                      <option key={method} value={method}>
                        {t(`purchasing.methods.${method}`)}
                      </option>
                    ))}
                  </Select>
                </label>
                <Field
                  label={t('purchasing.reference')}
                  value={payReference}
                  onChange={(event) => setPayReference(event.target.value)}
                  maxLength={100}
                />
              </div>
            ) : null}
          </Card>
        ) : null}

        <Button
          variant="primary"
          className="w-full"
          onClick={() => void submit()}
          disabled={pending}
        >
          {pending ? t('common.saving') : t('purchasing.receive')}
        </Button>
      </div>
    </div>
  );
}

function Row({ term, value, strong = false }: { term: string; value: string; strong?: boolean }) {
  return (
    <div
      className={
        strong
          ? 'flex justify-between gap-3 py-1.5 font-semibold'
          : 'flex justify-between gap-3 py-1.5'
      }
    >
      <dt>{term}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}
