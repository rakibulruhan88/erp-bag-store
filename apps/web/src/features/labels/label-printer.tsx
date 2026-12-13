'use client';

import {
  STOCK_QUANTITIES_BATCH,
  type StockLocation,
  type VariantSearchHit,
  readCount,
} from '@bag-erp/shared';
import { Printer, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Portal } from 'radix-ui';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { VariantSearchBox } from '@/features/catalog/variant-search-box';
import { PageHeader } from '@/components/ui/page-header';
import { Select } from '@/components/ui/select';
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table';
import { itemOf, type LabelItem } from './items';
import { browserApi } from '@/lib/browser-api';
import { formatMoney, formatNumber } from '@/lib/format';
import { useStoredState } from '@/lib/use-stored-state';
import {
  Label,
  LABEL_SIZES,
  LabelSheet,
  type LabelContent,
  type LabelOptions,
  type LabelSize,
} from './label-sheet';

const MAX_COPIES = 500;
const PREVIEW_COUNT = 6;
const DEFAULT_OPTIONS: LabelOptions = {
  size: 'roll50',
  showName: true,
  showPrice: true,
  showCode: true,
  showShop: false,
};

/** Sizes in the order the list offers them. */
const SIZE_CHOICES: { size: LabelSize; labelKey: string }[] = [
  { size: 'roll50', labelKey: 'sizeRoll50' },
  { size: 'roll50x30', labelKey: 'sizeRoll50x30' },
  { size: 'roll40', labelKey: 'sizeRoll40' },
  { size: 'roll38', labelKey: 'sizeRoll38' },
  { size: 'roll62', labelKey: 'sizeRoll62' },
  { size: 'a4', labelKey: 'sizeA4' },
];

/** How many of each variant are at a location, asked in batches the API accepts. */
async function quantitiesAt(
  locationId: string,
  variantIds: string[],
): Promise<Record<string, number> | null> {
  const result: Record<string, number> = {};
  for (let start = 0; start < variantIds.length; start += STOCK_QUANTITIES_BATCH) {
    const batch = variantIds.slice(start, start + STOCK_QUANTITIES_BATCH);
    const { data } = await browserApi.GET('/api/v1/inventory/quantities', {
      params: { query: { locationId, variantIds: batch.join(',') } },
    });
    if (!data) {
      return null;
    }
    Object.assign(result, data.quantities);
  }
  return result;
}

function parseOptions(raw: unknown): LabelOptions | null {
  if (typeof raw !== 'object' || raw === null) {
    return null;
  }
  const value = raw as Record<string, unknown>;
  const size = Object.keys(LABEL_SIZES).find((key) => key === value.size) as LabelSize | undefined;
  return size
    ? {
        size,
        showName: value.showName !== false,
        showPrice: value.showPrice !== false,
        showCode: value.showCode !== false,
        showShop: value.showShop === true,
      }
    : null;
}

/**
 * Choose what to print labels for, by scanning or searching, say how many of
 * each, and print. The label size and what a label shows are remembered by
 * this browser, since they belong to the printer next to it.
 */
export function LabelPrinter({
  initial,
  shopName,
  stockLocations,
  defaultLocationId,
}: {
  initial: LabelItem[];
  /** The business's name from settings; empty until the owner sets it. */
  shopName: string;
  /** Where stock can be counted from; empty for those who may not see stock. */
  stockLocations: StockLocation[];
  defaultLocationId: string | null;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const [items, setItems] = useState(initial);
  const [options, setOptions] = useStoredState('label-options', DEFAULT_OPTIONS, parseOptions);
  const [stockLocationId, setStockLocationId] = useState(
    defaultLocationId ?? stockLocations[0]?.id ?? '',
  );
  const [stockState, setStockState] = useState<
    | { kind: 'idle' }
    | { kind: 'loading' }
    | { kind: 'done'; location: string; capped: boolean }
    | { kind: 'failed' }
  >({ kind: 'idle' });

  async function copiesFromStock() {
    const location = stockLocations.find((place) => place.id === stockLocationId);
    if (!location || items.length === 0) {
      return;
    }
    setStockState({ kind: 'loading' });
    try {
      const quantities = await quantitiesAt(
        location.id,
        items.map((item) => item.variantId),
      );
      if (!quantities) {
        setStockState({ kind: 'failed' });
        return;
      }
      const capped = items.some((item) => (quantities[item.variantId] ?? 0) > MAX_COPIES);
      setItems((list) =>
        list.map((item) => ({
          ...item,
          copies: Math.min(MAX_COPIES, quantities[item.variantId] ?? 0),
        })),
      );
      setStockState({ kind: 'done', location: location.name, capped });
    } catch {
      setStockState({ kind: 'failed' });
    }
  }

  function add(hit: VariantSearchHit) {
    setItems((list) =>
      list.some((item) => item.variantId === hit.id)
        ? list.map((item) =>
            item.variantId === hit.id
              ? { ...item, copies: Math.min(MAX_COPIES, item.copies + 1) }
              : item,
          )
        : [...list, itemOf(hit, hit.product.name)],
    );
  }

  const setCopies = (variantId: string, copies: number) => {
    setStockState({ kind: 'idle' });
    setItems((list) =>
      list.map((item) =>
        item.variantId === variantId
          ? { ...item, copies: Math.max(0, Math.min(MAX_COPIES, Math.floor(copies) || 0)) }
          : item,
      ),
    );
  };

  const labels: LabelContent[] = items.flatMap((item) =>
    Array.from({ length: item.copies }, (_, index) => ({
      key: `${item.variantId}-${index}`,
      name: item.name,
      kind: item.kind,
      code: item.code,
      retailPrice: item.retailPrice,
    })),
  );

  return (
    <>
      <PageHeader
        title={t('labels.title')}
        subtitle={t('labels.subtitle')}
        actions={
          <Button variant="primary" onClick={() => window.print()} disabled={labels.length === 0}>
            <Printer aria-hidden />
            {t('labels.print')}
          </Button>
        }
      />

      <div className="grid items-start gap-4 lg:grid-cols-main-aside">
        <div className="min-w-0 space-y-4">
          <Card className="overflow-hidden">
            <div className="space-y-2 p-4 pb-3">
              <h2 className="text-sm font-semibold">{t('labels.itemsTitle')}</h2>
              <VariantSearchBox
                onPick={add}
                placeholder={t('labels.searchPlaceholder')}
                autoFocus
              />
            </div>

            {items.length === 0 ? (
              <p className="border-t border-border px-4 py-8 text-center text-muted-foreground">
                {t('labels.emptyItems')}
              </p>
            ) : (
              <Table>
                <TableHead>
                  <Th>{t('labels.item')}</Th>
                  <Th>{t('labels.code')}</Th>
                  <Th className="text-right">{t('labels.copies')}</Th>
                  <Th />
                </TableHead>
                <tbody>
                  {items.map((item) => {
                    const label = [item.name, item.kind].filter(Boolean).join(' · ');
                    return (
                      <Tr key={item.variantId}>
                        <Td className="align-middle">
                          <span className="block">{item.name}</span>
                          <span className="block text-xs text-muted-foreground">
                            {item.kind || t('labels.single')} ·{' '}
                            <span className="tabular-nums">
                              {formatMoney(item.retailPrice, locale)}
                            </span>
                          </span>
                        </Td>
                        <Td lang="en" className="align-middle tabular-nums text-xs">
                          {item.code}
                        </Td>
                        <Td className="text-right align-middle">
                          <Input
                            inputMode="numeric"
                            min={0}
                            max={MAX_COPIES}
                            value={item.copies}
                            onChange={(event) =>
                              setCopies(item.variantId, readCount(event.target.value) ?? 0)
                            }
                            aria-label={t('labels.copiesOf', { name: label })}
                            className="ml-auto h-7 w-20 text-right tabular-nums"
                          />
                        </Td>
                        <Td className="w-0 align-middle">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-7"
                            aria-label={t('labels.remove', { name: label })}
                            onClick={() =>
                              setItems((list) =>
                                list.filter((had) => had.variantId !== item.variantId),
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
          </Card>

          {labels.length > 0 ? (
            <Card className="space-y-3 p-4">
              <h2 className="text-sm font-semibold">{t('labels.previewTitle')}</h2>
              <div className="flex flex-wrap items-start gap-3 rounded-md bg-surface-muted p-3">
                {labels.slice(0, PREVIEW_COUNT).map((label) => (
                  <div key={label.key} className="rounded-[2px] shadow-card">
                    <Label label={label} options={options} shopName={shopName} />
                  </div>
                ))}
                {labels.length > PREVIEW_COUNT ? (
                  <span className="self-center text-muted-foreground">
                    {t('labels.previewMore', {
                      count: formatNumber(labels.length - PREVIEW_COUNT, locale),
                    })}
                  </span>
                ) : null}
              </div>
            </Card>
          ) : null}
        </div>

        <div className="min-w-0 space-y-4">
          <Card className="space-y-3.5 p-4">
            <h2 className="text-sm font-semibold">{t('labels.settingsTitle')}</h2>
            <label className="block space-y-1">
              <span className="block">{t('labels.size')}</span>
              <Select
                value={options.size}
                onChange={(event) =>
                  setOptions({ ...options, size: event.target.value as LabelSize })
                }
              >
                {SIZE_CHOICES.map((choice) => (
                  <option key={choice.size} value={choice.size}>
                    {t(`labels.${choice.labelKey}` as 'labels.sizeRoll50')}
                  </option>
                ))}
              </Select>
            </label>
            {options.size === 'roll38' || options.size === 'roll40' ? (
              <p className="text-xs text-muted-foreground">{t('labels.narrowHint')}</p>
            ) : null}
            <div className="space-y-2">
              <Checkbox
                label={t('labels.showShop')}
                checked={options.showShop && shopName !== ''}
                disabled={shopName === ''}
                onChange={(event) => setOptions({ ...options, showShop: event.target.checked })}
              />
              {shopName === '' ? (
                <p className="text-xs text-muted-foreground">{t('labels.noShopName')}</p>
              ) : null}
              <Checkbox
                label={t('labels.showName')}
                checked={options.showName}
                onChange={(event) => setOptions({ ...options, showName: event.target.checked })}
              />
              <Checkbox
                label={t('labels.showPrice')}
                checked={options.showPrice}
                onChange={(event) => setOptions({ ...options, showPrice: event.target.checked })}
              />
              <Checkbox
                label={t('labels.showCode')}
                checked={options.showCode}
                onChange={(event) => setOptions({ ...options, showCode: event.target.checked })}
              />
            </div>
          </Card>

          {stockLocations.length > 0 ? (
            <Card className="space-y-3 p-4">
              <div className="space-y-1">
                <h2 className="text-sm font-semibold">{t('labels.fromStockTitle')}</h2>
                <p className="text-muted-foreground">{t('labels.fromStockHint')}</p>
              </div>
              <label className="block space-y-1">
                <span className="block">{t('labels.fromStockLocation')}</span>
                <Select
                  value={stockLocationId}
                  onChange={(event) => {
                    setStockLocationId(event.target.value);
                    setStockState({ kind: 'idle' });
                  }}
                >
                  {stockLocations.map((place) => (
                    <option key={place.id} value={place.id}>
                      {place.name}
                    </option>
                  ))}
                </Select>
              </label>
              <Button
                className="w-full"
                onClick={copiesFromStock}
                disabled={items.length === 0 || stockState.kind === 'loading'}
              >
                {stockState.kind === 'loading'
                  ? t('labels.fromStockLoading')
                  : t('labels.fromStockButton')}
              </Button>
              {stockState.kind === 'done' ? (
                <p role="status" className="animate-fade-in text-xs text-muted-foreground">
                  {t('labels.fromStockDone', { location: stockState.location })}
                  {stockState.capped
                    ? ` ${t('labels.fromStockCapped', { max: formatNumber(MAX_COPIES, locale) })}`
                    : ''}
                </p>
              ) : null}
              {stockState.kind === 'failed' ? (
                <p role="alert" className="text-xs text-danger">
                  {t('errors.UNEXPECTED')}
                </p>
              ) : null}
            </Card>
          ) : null}

          <Card className="space-y-3 p-4">
            <p className="font-medium" role="status">
              {t('labels.total', { count: formatNumber(labels.length, locale) })}
            </p>
            <Button
              variant="primary"
              className="w-full"
              onClick={() => window.print()}
              disabled={labels.length === 0}
            >
              <Printer aria-hidden />
              {t('labels.print')}
            </Button>
            <p className="text-xs text-muted-foreground">{t('labels.printHint')}</p>
          </Card>
        </div>
      </div>

      <Portal.Root className="print-root">
        <LabelSheet labels={labels} options={options} shopName={shopName} />
      </Portal.Root>
    </>
  );
}
