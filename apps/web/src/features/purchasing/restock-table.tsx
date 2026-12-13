'use client';

import { readCount } from '@bag-erp/shared';
import type { RestockList, RestockRow } from '@bag-erp/shared';
import { ClipboardCopy, Download, ShoppingCart } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { formatMoney, formatNumber } from '@/lib/format';

/** Where a draft order from this page waits for the order form to pick it up. */
export const RESTOCK_DRAFT_KEY = 'restock-order';

export interface RestockDraft {
  supplierId: string | null;
  locationId: string;
  lines: Array<{
    variantId: string;
    name: string;
    kind: string;
    sku: string;
    quantity: string;
    unitPrice: string;
  }>;
}

interface Group {
  supplier: { id: string; name: string } | null;
  rows: RestockRow[];
}

/**
 * What to buy, grouped by the supplier each item last came from. Quantities
 * start at the suggestion and can be changed; each group becomes a purchase
 * order or a message to the supplier.
 */
export function RestockTable({ list, supplierId }: { list: RestockList; supplierId?: string }) {
  const t = useTranslations();
  const locale = useLocale();
  const format = useFormatter();
  const router = useRouter();
  const [quantities, setQuantities] = useState<Record<string, string>>(() =>
    Object.fromEntries(list.rows.map((row) => [row.variantId, String(row.suggested)])),
  );
  const [copied, setCopied] = useState<string | null>(null);
  /** The message, shown to copy by hand when the browser will not let the page copy it. */
  const [manual, setManual] = useState<{ group: string; text: string } | null>(null);
  const n = (value: number) => formatNumber(value, locale);
  const qty = (row: RestockRow) => {
    const value = readCount(quantities[row.variantId] ?? '');
    return value !== null && value > 0 ? value : 0;
  };

  const groups: Group[] = [];
  for (const row of list.rows) {
    const key = row.lastPurchase?.supplier.id ?? null;
    const group = groups.find((item) => (item.supplier?.id ?? null) === key);
    if (group) {
      group.rows.push(row);
    } else {
      groups.push({ supplier: row.lastPurchase?.supplier ?? null, rows: [row] });
    }
  }

  async function copy(group: Group) {
    const wanted = group.rows.filter((row) => qty(row) > 0);
    const text = [
      t('restock.messageHeading', { place: list.location.name }),
      '',
      ...wanted.map(
        (row) =>
          `${[row.productName, row.variantLabel].filter(Boolean).join(' · ')} (${row.sku}): ${qty(row)}`,
      ),
    ].join('\n');
    const key = group.supplier?.id ?? 'none';
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setManual(null);
    } catch {
      setCopied(null);
      setManual({ group: key, text });
    }
  }

  function order(group: Group) {
    const draft: RestockDraft = {
      supplierId: group.supplier?.id ?? null,
      locationId: list.location.id,
      lines: group.rows
        .filter((row) => qty(row) > 0)
        .map((row) => ({
          variantId: row.variantId,
          name: row.productName,
          kind: row.variantLabel,
          sku: row.sku,
          quantity: String(qty(row)),
          unitPrice: row.lastPurchase?.unitCost ?? '',
        })),
    };
    sessionStorage.setItem(RESTOCK_DRAFT_KEY, JSON.stringify(draft));
    router.push('/purchases/orders/new?from=restock');
  }

  const exportHref = `/api/v1/restock/export?locationId=${list.location.id}${supplierId ? `&supplierId=${supplierId}` : ''}`;

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <a href={exportHref} download className={buttonVariants({ variant: 'secondary' })}>
          <Download aria-hidden />
          {t('restock.download')}
        </a>
      </div>
      {groups.map((group) => (
        <Card key={group.supplier?.id ?? 'none'} className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 p-4 pb-3">
            <h2 className="text-sm font-semibold">
              {group.supplier?.name ?? t('restock.noSupplier')}
            </h2>
            <span className="flex flex-wrap items-center gap-2">
              {copied === (group.supplier?.id ?? 'none') ? (
                <span role="status" className="animate-fade-in text-xs text-success">
                  {t('restock.copied')}
                </span>
              ) : null}
              <Button size="sm" onClick={() => void copy(group)}>
                <ClipboardCopy aria-hidden />
                {t('restock.copyWhatsApp')}
              </Button>
              <Button size="sm" variant="primary" onClick={() => order(group)}>
                <ShoppingCart aria-hidden />
                {t('restock.createOrder')}
              </Button>
            </span>
          </div>
          {manual?.group === (group.supplier?.id ?? 'none') ? (
            <div className="space-y-1 px-4 pb-3">
              <p className="text-xs text-muted-foreground">{t('restock.copyByHand')}</p>
              <Textarea
                readOnly
                rows={Math.min(8, manual.text.split('\n').length)}
                value={manual.text}
                onFocus={(event) => event.currentTarget.select()}
                autoFocus
              />
            </div>
          ) : null}
          <Table>
            <TableHead>
              <Th>{t('stock.item')}</Th>
              <Th className="text-right">{t('restock.onHand')}</Th>
              <Th className="text-right">{t('restock.lowAt')}</Th>
              <Th className="text-right">{t('restock.onOrder')}</Th>
              <Th className="text-right">{t('restock.sold30')}</Th>
              <Th>{t('restock.lastBought')}</Th>
              <Th className="text-right">{t('restock.toBuy')}</Th>
            </TableHead>
            <tbody>
              {group.rows.map((row) => {
                const label = [row.productName, row.variantLabel].filter(Boolean).join(' · ');
                return (
                  <Tr key={row.variantId}>
                    <Td className="min-w-44 align-middle">
                      {row.productName}
                      <span className="block text-xs text-muted-foreground">
                        {row.variantLabel || t('stock.single')} ·{' '}
                        <span lang="en" className="whitespace-nowrap tabular-nums">
                          {row.sku}
                        </span>
                      </span>
                    </Td>
                    <Td className="text-right align-middle tabular-nums text-danger">
                      {n(row.onHand)}
                    </Td>
                    <Td className="text-right align-middle tabular-nums">
                      {row.reorderLevel === null ? '—' : n(row.reorderLevel)}
                    </Td>
                    <Td className="text-right align-middle tabular-nums">{n(row.onOrder)}</Td>
                    <Td className="text-right align-middle tabular-nums">{n(row.sold30)}</Td>
                    <Td className="align-middle text-xs text-muted-foreground">
                      {row.lastPurchase ? (
                        <>
                          {format.dateTime(new Date(row.lastPurchase.at), { dateStyle: 'medium' })}
                          {row.lastPurchase.unitCost ? (
                            <span className="block tabular-nums">
                              {formatMoney(row.lastPurchase.unitCost, locale)}
                            </span>
                          ) : null}
                        </>
                      ) : (
                        '—'
                      )}
                    </Td>
                    <Td className="text-right align-middle">
                      <Input
                        inputMode="numeric"
                        min={0}
                        value={quantities[row.variantId] ?? ''}
                        onChange={(event) =>
                          setQuantities((all) => ({ ...all, [row.variantId]: event.target.value }))
                        }
                        aria-label={t('purchasing.quantityOf', { name: label })}
                        className="ml-auto h-7 w-20 text-right tabular-nums"
                      />
                    </Td>
                  </Tr>
                );
              })}
            </tbody>
          </Table>
        </Card>
      ))}
    </div>
  );
}
