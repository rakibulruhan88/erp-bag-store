'use client';

import type { StockLevelPage, StockRow } from '@bag-erp/shared';
import { ArrowUpRight, ChevronDown, ChevronRight, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { StatusBadge } from '@/components/ui/status-badge';
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table';
import { cn } from '@/lib/cn';
import { formatNumber } from '@/lib/format';
import { ReorderLevelInput } from './reorder-level-input';
import { groupStock, isLow, needingStockAt, type StockGroup } from './stock-groups';
import { LocationDot } from '@/components/location-dot';

type Location = StockLevelPage['locations'][number];

/**
 * The stock list, one row per product. A product with variants starts folded,
 * showing its sums; a click opens its variants. With a search or a status
 * filter the products start open, since the reader is looking for a variant.
 */
export function StockTable({
  rows,
  locations,
  location,
  canAdjustHere,
  startOpen,
}: {
  rows: StockRow[];
  locations: Location[];
  /** One location chosen: a quantity, low-stock level and status per row. */
  location: Location | null;
  canAdjustHere: boolean;
  startOpen: boolean;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const n = (value: number) => formatNumber(value, locale);
  const columns = location ? [location] : locations;
  const groups = groupStock(
    rows,
    columns.map((item) => item.id),
  );
  const [open, setOpen] = useState<Set<string>>(
    () => new Set(startOpen ? groups.map((group) => group.productId) : []),
  );

  const toggle = (productId: string) =>
    setOpen((current) => {
      const next = new Set(current);
      if (!next.delete(productId)) {
        next.add(productId);
      }
      return next;
    });

  const quantityCell = (qty: number, low: boolean, key: string, strong = false) => (
    <Td
      key={key}
      className={cn(
        'text-right align-middle tabular-nums',
        !location && 'max-md:hidden',
        strong && 'font-medium',
        qty === 0 && !low && 'text-muted-foreground',
        low && 'font-medium',
        low && (qty === 0 ? 'text-danger' : 'text-warning'),
      )}
    >
      {low ? (
        // Never colour alone: a sign beside the figure, and the word for it.
        <span
          className="inline-flex items-center gap-1"
          title={qty === 0 ? t('stock.badgeOut') : t('stock.badgeLow')}
        >
          <TriangleAlert className="size-3.5" aria-hidden />
          <span className="sr-only">{qty === 0 ? t('stock.badgeOut') : t('stock.badgeLow')}</span>
          {n(qty)}
        </span>
      ) : (
        n(qty)
      )}
    </Td>
  );

  /** On a phone the places fold in under the name: each with stock, or short of it. */
  const phonePlaces = (quantities: Record<string, number>, low: (id: string) => boolean) =>
    location ? null : (
      <span className="mt-1.5 flex flex-wrap gap-x-3.5 gap-y-1 md:hidden">
        {locations
          .filter((item) => (quantities[item.id] ?? 0) > 0 || low(item.id))
          .map((item) => {
            const qty = quantities[item.id] ?? 0;
            return (
              <span
                key={item.id}
                className={cn(
                  'inline-flex items-center gap-1.5 tabular-nums',
                  low(item.id) && (qty === 0 ? 'text-danger' : 'text-warning'),
                )}
              >
                <LocationDot locationId={item.id} />
                <span title={item.name}>{item.code}</span>
                <span className="font-medium">{n(qty)}</span>
                {low(item.id) ? (
                  <>
                    <TriangleAlert className="size-3.5" aria-hidden />
                    <span className="sr-only">
                      {qty === 0 ? t('stock.badgeOut') : t('stock.badgeLow')}
                    </span>
                  </>
                ) : null}
              </span>
            );
          })}
      </span>
    );

  const statusBadge = (qty: number, low: boolean) =>
    qty === 0 ? (
      <StatusBadge tone="danger">{t('stock.badgeOut')}</StatusBadge>
    ) : low ? (
      <StatusBadge tone="warning">{t('stock.badgeLow')}</StatusBadge>
    ) : (
      <StatusBadge tone="success">{t('stock.badgeOk')}</StatusBadge>
    );

  /** A variant's own row: under its product, or alone for a product of one kind. */
  const variantRow = (row: StockRow, nested: boolean) => {
    const label = [row.productName, row.variantLabel].filter(Boolean).join(' · ');
    return (
      <Tr key={row.variantId} className={cn(nested && 'bg-surface-muted/50')}>
        <Td className={cn('align-middle', nested ? 'pl-12' : 'pl-9')}>
          {nested ? (
            <span className="block">{row.variantLabel || t('stock.single')}</span>
          ) : (
            <Link href={`/products/${row.productId}`} className="font-medium hover:underline">
              {row.productName}
            </Link>
          )}
          <span className="block text-xs text-muted-foreground">
            {nested ? null : `${row.variantLabel || t('stock.single')} · `}
            <Link
              href={`/inventory/history?variantId=${row.variantId}`}
              lang="en"
              className="whitespace-nowrap tabular-nums hover:underline"
            >
              {row.sku}
            </Link>
          </span>
          {phonePlaces(row.quantities, (id) => isLow(row, id))}
        </Td>
        {location ? (
          <>
            {quantityCell(row.quantities[location.id] ?? 0, false, 'qty', true)}
            <Td className="text-right align-middle tabular-nums">
              {canAdjustHere ? (
                <ReorderLevelInput
                  locationId={location.id}
                  variantId={row.variantId}
                  value={row.reorderLevels[location.id] ?? null}
                  label={label}
                />
              ) : (
                (row.reorderLevels[location.id] ?? t('stock.notWatched'))
              )}
            </Td>
            <Td className="align-middle">
              {statusBadge(row.quantities[location.id] ?? 0, isLow(row, location.id))}
            </Td>
          </>
        ) : (
          <>
            {locations.map((item) =>
              quantityCell(row.quantities[item.id] ?? 0, isLow(row, item.id), item.id),
            )}
            <Td className="text-right align-middle text-base font-semibold tabular-nums">
              {n(row.total)}
            </Td>
          </>
        )}
      </Tr>
    );
  };

  /** A product's folded row: its sums, and a button that shows its variants. */
  const productRow = (group: StockGroup) => {
    const isOpen = open.has(group.productId);
    const needing = location ? needingStockAt(group, location.id) : 0;
    const total = location ? (group.quantities[location.id] ?? 0) : group.total;
    return (
      <Tr key={group.productId}>
        <Td className="align-middle">
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-expanded={isOpen}
              aria-label={t('stock.toggleProduct', { name: group.productName })}
              onClick={() => toggle(group.productId)}
              className="-ml-2 flex min-w-0 items-center gap-2 rounded-md py-0.5 pr-2 pl-1 text-left text-foreground transition-colors duration-150 hover:bg-foreground/5"
            >
              {isOpen ? (
                <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              ) : (
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              )}
              <span className="min-w-0">
                <span className="block font-medium">{group.productName}</span>
                <span className="block text-xs text-muted-foreground">
                  {t('stock.variantCount', { count: group.variants.length })}
                </span>
              </span>
            </button>
            <Link
              href={`/products/${group.productId}`}
              aria-label={t('stock.openProduct', { name: group.productName })}
              title={t('stock.openProduct', { name: group.productName })}
              className="relative ml-auto rounded-md p-1 text-muted-foreground transition-colors duration-150 after:absolute after:top-1/2 after:left-1/2 after:size-8 after:-translate-1/2 hover:bg-foreground/5 hover:text-foreground"
            >
              <ArrowUpRight className="size-4" aria-hidden />
            </Link>
          </div>
          <div className="pl-5">{phonePlaces(group.quantities, (id) => group.lowAt.has(id))}</div>
        </Td>
        {location ? (
          <>
            {quantityCell(total, group.lowAt.has(location.id), 'qty', true)}
            <Td />
            <Td className="align-middle">
              {total === 0 ? (
                <StatusBadge tone="danger">{t('stock.badgeOut')}</StatusBadge>
              ) : needing > 0 ? (
                <StatusBadge tone="warning">
                  {t('stock.variantsNeedStock', { count: needing })}
                </StatusBadge>
              ) : (
                <StatusBadge tone="success">{t('stock.badgeOk')}</StatusBadge>
              )}
            </Td>
          </>
        ) : (
          <>
            {locations.map((item) =>
              quantityCell(group.quantities[item.id] ?? 0, group.lowAt.has(item.id), item.id),
            )}
            <Td className="text-right align-middle text-base font-semibold tabular-nums">
              {n(total)}
            </Td>
          </>
        )}
      </Tr>
    );
  };

  return (
    <Table stack={location !== null}>
      <TableHead>
        <Th>{t('stock.item')}</Th>
        {location ? (
          <>
            <Th className="text-right">{t('stock.onHand')}</Th>
            <Th className="text-right">{t('stock.lowAt')}</Th>
            <Th>{t('stock.status')}</Th>
          </>
        ) : (
          <>
            {locations.map((item) => (
              <Th key={item.id} className="text-right max-md:hidden" title={item.name}>
                <span className="inline-flex items-center gap-1.5">
                  <LocationDot locationId={item.id} />
                  {item.code}
                </span>
              </Th>
            ))}
            <Th className="text-right">{t('stock.total')}</Th>
          </>
        )}
      </TableHead>
      <tbody>
        {groups.flatMap((group) => {
          const [only] = group.variants;
          if (group.variants.length === 1 && only) {
            return [variantRow(only, false)];
          }
          return [
            productRow(group),
            ...(open.has(group.productId)
              ? group.variants.map((row) => variantRow(row, true))
              : []),
          ];
        })}
      </tbody>
    </Table>
  );
}
