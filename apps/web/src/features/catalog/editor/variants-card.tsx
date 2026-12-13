'use client';

import {
  ATTRIBUTE_KINDS,
  unitProfit,
  type AttributeKind,
  type AttributeValue,
} from '@bag-erp/shared';
import { ChevronDown, ChevronRight, History, Plus, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { StatusBadge } from '@/components/ui/status-badge';
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table';
import { errorKeyOf, type ErrorKey } from '@/lib/api-error';
import { browserApi } from '@/lib/browser-api';
import { cn } from '@/lib/cn';
import { formatMoney, formatNumber } from '@/lib/format';
import { linesOf, withRow, withValue, type Draft, type VariantLine } from './draft';
import { PriceHistoryDialog } from './price-history-dialog';

const KIND_LABEL = { COLOR: 'color', SIZE: 'size', MATERIAL: 'material' } as const;

/**
 * Variants the way a shop owner thinks of them: say which options the product
 * comes in and what values each has, and every combination appears as a row
 * to price. Rows of the first option are grouped; a group's price fills all
 * of its rows.
 */
export function VariantsCard({
  draft,
  update,
  attributes,
  onAttributeCreated,
  editable,
  canPrice,
  priceDirty,
  reason,
  onReasonChange,
  onFailure,
  costs,
}: {
  draft: Draft;
  update: (change: (draft: Draft) => Draft) => void;
  attributes: AttributeValue[];
  onAttributeCreated: (attribute: AttributeValue) => void;
  editable: boolean;
  /** May change the price of a variant that already exists. */
  canPrice: boolean;
  priceDirty: boolean;
  reason: string;
  onReasonChange: (reason: string) => void;
  onFailure: (failure: ErrorKey | null) => void;
  /**
   * Average cost by variant id, for those who may see costs; `undefined`
   * hides profit altogether. A variant missing from it has no cost yet.
   */
  costs?: Record<string, string>;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const [editing, setEditing] = useState<AttributeKind | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [history, setHistory] = useState<{ id: string; label: string } | null>(null);

  const nameOf = (valueId: string | null) =>
    attributes.find((item) => item.id === valueId)?.name ?? '';
  const lines = linesOf(draft);
  const inUse = draft.options.filter((option) => option.valueIds.length > 0);
  const groupKind = inUse.length >= 2 ? inUse[0]?.kind : undefined;
  /** Values an existing variant has: taking one away would orphan the variant. */
  const locked = new Set(
    lines.filter((line) => line.row.id).flatMap((line) => Object.values(line.combo)),
  );
  const unusedKinds = ATTRIBUTE_KINDS.filter(
    (kind) => !draft.options.some((option) => option.kind === kind),
  );

  function labelOf(line: VariantLine, skip?: AttributeKind): string {
    const kinds = [
      ...inUse.map((option) => option.kind),
      ...ATTRIBUTE_KINDS.filter((kind) => !inUse.some((option) => option.kind === kind)),
    ];
    const names = kinds
      .filter((kind) => kind !== skip && line.combo[kind])
      .map((kind) => nameOf(line.combo[kind]));
    return names.join(' / ') || t('products.single');
  }

  const priceLocked = (line: VariantLine) =>
    !editable || line.row.excluded || (line.row.id !== null && !canPrice);

  /** "Profit ৳300.00 a piece · 33.3%", worked out from the price as it is typed. */
  function profitNote(variantId: string, price: string): ReactNode {
    const cost = costs?.[variantId];
    if (!cost) {
      return <span className="text-xs text-muted-foreground">{t('products.noCostYet')}</span>;
    }
    const result = unitProfit(price, cost);
    if (!result) {
      return null;
    }
    const loss = result.profit.startsWith('-');
    return (
      <span className={cn('text-xs tabular-nums', loss ? 'text-danger' : 'text-muted-foreground')}>
        {t(loss ? 'products.lossEach' : 'products.profitEach', {
          amount: formatMoney(loss ? result.profit.slice(1) : result.profit, locale),
        })}
        {result.marginPercent !== null
          ? ` · ${formatNumber(Number(result.marginPercent), locale)}%`
          : ''}
      </span>
    );
  }

  function row(line: VariantLine, indent: boolean): ReactNode {
    const { key, row: data } = line;
    const label = labelOf(line);
    const set = (change: Parameters<typeof withRow>[2]) => update((d) => withRow(d, key, change));

    return (
      <Tr key={key} className={data.excluded ? 'bg-surface-muted' : undefined}>
        <Td className={cn('w-full align-middle', indent && 'pl-11')}>
          <span className={cn('block', data.excluded && 'text-muted-foreground')}>
            {labelOf(line, indent ? groupKind : undefined)}
          </span>
          <span className="mt-0.5 flex flex-wrap items-center gap-2">
            {data.sku ? (
              <span
                lang="en"
                className="text-xs whitespace-nowrap text-muted-foreground tabular-nums"
              >
                {data.sku}
              </span>
            ) : data.excluded ? (
              <span className="text-xs text-muted-foreground">{t('products.notMade')}</span>
            ) : (
              <StatusBadge tone="info">{t('products.newBadge')}</StatusBadge>
            )}
            {data.id && !data.isActive ? (
              <StatusBadge tone="neutral">{t('common.inactive')}</StatusBadge>
            ) : null}
            {costs && data.id && !data.excluded ? profitNote(data.id, data.retailPrice) : null}
          </span>
        </Td>
        {data.excluded ? (
          <Td colSpan={3} />
        ) : (
          <>
            <Td className="px-2 align-middle">
              <Input
                inputMode="decimal"
                value={data.retailPrice}
                onChange={(event) => set({ retailPrice: event.target.value })}
                disabled={priceLocked(line)}
                aria-label={t('products.priceOf', { name: label })}
                className="h-7 w-24 text-right tabular-nums"
              />
            </Td>
            <Td className="px-2 align-middle">
              <Input
                inputMode="decimal"
                value={data.wholesalePrice}
                onChange={(event) => set({ wholesalePrice: event.target.value })}
                disabled={priceLocked(line)}
                aria-label={t('products.wholesaleOf', { name: label })}
                className="h-7 w-24 text-right tabular-nums"
              />
            </Td>
            <Td className="px-2 align-middle">
              <Input
                value={data.barcode}
                onChange={(event) => set({ barcode: event.target.value })}
                disabled={!editable}
                maxLength={32}
                autoComplete="off"
                aria-label={t('products.barcodeOf', { name: label })}
                className="h-7 w-32 tabular-nums text-xs"
              />
            </Td>
          </>
        )}
        <Td className="px-2 align-middle">
          <span className="flex items-center justify-end gap-1">
            {data.id ? (
              <>
                <label className="flex items-center gap-1.5 text-xs whitespace-nowrap text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={data.isActive}
                    onChange={(event) => set({ isActive: event.target.checked })}
                    disabled={!editable}
                    className="size-4 accent-(--accent)"
                  />
                  {t('common.active')}
                </label>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-7"
                  aria-label={`${t('products.history')}: ${label}`}
                  onClick={() => setHistory({ id: data.id as string, label })}
                >
                  <History aria-hidden />
                </Button>
              </>
            ) : editable ? (
              <Button variant="ghost" size="sm" onClick={() => set({ excluded: !data.excluded })}>
                {data.excluded ? t('products.include') : t('products.exclude')}
              </Button>
            ) : null}
          </span>
        </Td>
      </Tr>
    );
  }

  function group(valueId: string, members: VariantLine[]): ReactNode {
    const open = !collapsed.has(valueId);
    const name = nameOf(valueId);
    const priced = members.filter((line) => !priceLocked(line));
    const shared = (field: 'retailPrice' | 'wholesalePrice') => {
      const first = priced[0]?.row[field] ?? '';
      return priced.every((line) => line.row[field] === first) ? first : '';
    };
    const setAll = (field: 'retailPrice' | 'wholesalePrice', value: string) =>
      update((d) => priced.reduce((next, line) => withRow(next, line.key, { [field]: value }), d));

    return [
      <Tr key={`group-${valueId}`}>
        <Td className="px-2 align-middle">
          <button
            type="button"
            aria-expanded={open}
            aria-label={t('products.toggleGroup', { name })}
            onClick={() =>
              setCollapsed((current) => {
                const next = new Set(current);
                if (!next.delete(valueId)) {
                  next.add(valueId);
                }
                return next;
              })
            }
            className="flex items-center gap-2 rounded-md py-0.5 pr-2 text-left transition-colors duration-150 hover:bg-foreground/5"
          >
            {open ? (
              <ChevronDown className="size-4 text-muted-foreground" aria-hidden />
            ) : (
              <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
            )}
            <span>
              <span className="block font-medium">{name}</span>
              <span className="block text-xs text-muted-foreground">
                {t('products.groupCount', {
                  count: formatNumber(members.filter((line) => !line.row.excluded).length, locale),
                })}
              </span>
            </span>
          </button>
        </Td>
        <Td className="px-2 align-middle">
          <Input
            inputMode="decimal"
            value={shared('retailPrice')}
            onChange={(event) => setAll('retailPrice', event.target.value)}
            disabled={priced.length === 0}
            placeholder="—"
            aria-label={t('products.priceOf', { name })}
            className="h-7 w-24 text-right tabular-nums"
          />
        </Td>
        <Td className="px-2 align-middle">
          <Input
            inputMode="decimal"
            value={shared('wholesalePrice')}
            onChange={(event) => setAll('wholesalePrice', event.target.value)}
            disabled={priced.length === 0}
            placeholder="—"
            aria-label={t('products.wholesaleOf', { name })}
            className="h-7 w-24 text-right tabular-nums"
          />
        </Td>
        <Td colSpan={2} />
      </Tr>,
      ...(open ? members.map((line) => row(line, true)) : []),
    ];
  }

  const groups = groupKind
    ? (inUse[0]?.valueIds ?? []).map((valueId) => ({
        valueId,
        members: lines.filter((line) => line.combo[groupKind] === valueId),
      }))
    : [];
  const ungrouped = groupKind ? lines.filter((line) => !line.combo[groupKind]) : lines;

  return (
    <Card className="overflow-hidden">
      <div className="space-y-3 p-4">
        <h2 className="text-sm font-semibold">{t('products.variantsTitle')}</h2>
        {inUse.length === 0 ? (
          <p className="text-muted-foreground">{t('products.noOptionsHelp')}</p>
        ) : null}

        {draft.options.map((option) =>
          editing === option.kind && editable ? (
            <OptionEditor
              key={option.kind}
              option={option}
              kinds={[option.kind, ...unusedKinds]}
              values={attributes.filter((item) => item.kind === option.kind)}
              locked={locked}
              onKind={(kind) => {
                update((d) => ({
                  ...d,
                  options: d.options.map((item) =>
                    item.kind === option.kind ? { ...item, kind } : item,
                  ),
                }));
                setEditing(kind);
              }}
              onAdd={(valueId) => update((d) => withValue(d, option.kind, valueId))}
              onRemoveValue={(valueId) =>
                update((d) => ({
                  ...d,
                  options: d.options.map((item) =>
                    item.kind === option.kind
                      ? { ...item, valueIds: item.valueIds.filter((id) => id !== valueId) }
                      : item,
                  ),
                }))
              }
              onRemove={() => {
                update((d) => ({
                  ...d,
                  options: d.options.filter((item) => item.kind !== option.kind),
                }));
                setEditing(null);
              }}
              onDone={() => setEditing(null)}
              onCreated={onAttributeCreated}
              onFailure={onFailure}
            />
          ) : (
            <button
              key={option.kind}
              type="button"
              disabled={!editable}
              aria-label={t('products.editOption', {
                name: t(`products.${KIND_LABEL[option.kind]}`),
              })}
              onClick={() => setEditing(option.kind)}
              className="flex w-full flex-wrap items-center gap-x-4 gap-y-1.5 rounded-lg border border-border px-3 py-2.5 text-left transition-colors duration-150 ease-standard enabled:hover:bg-surface-muted"
            >
              <span className="w-20 shrink-0 font-medium">
                {t(`products.${KIND_LABEL[option.kind]}`)}
              </span>
              <span className="flex flex-wrap gap-1.5">
                {option.valueIds.map((valueId) => (
                  <span key={valueId} className="rounded-md bg-neutral-subtle px-2 py-0.5 text-xs">
                    {nameOf(valueId)}
                  </span>
                ))}
              </span>
            </button>
          ),
        )}

        {editable && unusedKinds.length > 0 ? (
          <Button
            variant="ghost"
            className="-ml-2 text-link hover:text-link"
            onClick={() => {
              const kind = unusedKinds[0];
              if (kind) {
                update((d) => ({ ...d, options: [...d.options, { kind, valueIds: [] }] }));
                setEditing(kind);
              }
            }}
          >
            <Plus aria-hidden />
            {draft.options.length === 0 ? t('products.addOption') : t('products.addAnotherOption')}
          </Button>
        ) : null}
      </div>

      {inUse.length > 0 ? (
        <>
          <Table>
            <TableHead>
              <Th>{t('products.variantColumn')}</Th>
              <Th className="px-2">{t('products.price')}</Th>
              <Th className="px-2">{t('products.wholesale')}</Th>
              <Th className="px-2">{t('products.barcode')}</Th>
              <Th />
            </TableHead>
            <tbody>
              {groups.flatMap(({ valueId, members }) => group(valueId, members))}
              {ungrouped.map((line) => row(line, false))}
            </tbody>
          </Table>
          {priceDirty ? (
            <div className="max-w-md animate-fade-in border-t border-border p-4">
              <Field
                label={t('products.priceReason')}
                value={reason}
                onChange={(event) => onReasonChange(event.target.value)}
                maxLength={200}
              />
            </div>
          ) : null}
        </>
      ) : null}

      {history ? (
        <PriceHistoryDialog
          variantId={history.id}
          title={history.label}
          onClose={() => setHistory(null)}
        />
      ) : null}
    </Card>
  );
}

function OptionEditor({
  option,
  kinds,
  values,
  locked,
  onKind,
  onAdd,
  onRemoveValue,
  onRemove,
  onDone,
  onCreated,
  onFailure,
}: {
  option: Draft['options'][number];
  /** The option's own kind and those not used by another option. */
  kinds: AttributeKind[];
  values: AttributeValue[];
  locked: Set<string | null>;
  onKind: (kind: AttributeKind) => void;
  onAdd: (valueId: string) => void;
  onRemoveValue: (valueId: string) => void;
  onRemove: () => void;
  onDone: () => void;
  onCreated: (attribute: AttributeValue) => void;
  onFailure: (failure: ErrorKey | null) => void;
}) {
  const t = useTranslations();
  const listId = useId();
  const [text, setText] = useState('');
  const [pending, setPending] = useState(false);

  const hasLocked = option.valueIds.some((valueId) => locked.has(valueId));

  async function add() {
    const name = text.trim();
    if (!name || pending) {
      return;
    }
    onFailure(null);
    const known = values.find((item) => item.name.toLowerCase() === name.toLowerCase());
    if (known) {
      if (!known.isActive) {
        onFailure('ATTRIBUTE_NOT_FOUND');
        return;
      }
      onAdd(known.id);
      setText('');
      return;
    }
    setPending(true);
    try {
      const { data, error } = await browserApi.POST('/api/v1/catalog/attributes', {
        body: { kind: option.kind, name },
      });
      if (data) {
        onCreated(data);
        onAdd(data.id);
        setText('');
      } else {
        onFailure(errorKeyOf(error));
      }
    } catch {
      onFailure('UNEXPECTED');
    }
    setPending(false);
  }

  return (
    <div className="animate-fade-in space-y-3 rounded-lg border border-border-strong p-3">
      <label className="block max-w-xs space-y-1">
        <span className="block">{t('products.optionName')}</span>
        <Select
          value={option.kind}
          onChange={(event) => onKind(event.target.value as AttributeKind)}
          disabled={option.valueIds.length > 0}
        >
          {kinds.map((kind) => (
            <option key={kind} value={kind}>
              {t(`products.${KIND_LABEL[kind]}`)}
            </option>
          ))}
        </Select>
      </label>

      <div className="space-y-1.5">
        <span className="block">{t('products.optionValues')}</span>
        {option.valueIds.length > 0 ? (
          <ul className="flex flex-wrap gap-1.5">
            {option.valueIds.map((valueId) => {
              const name = values.find((item) => item.id === valueId)?.name ?? '';
              return (
                <li
                  key={valueId}
                  className="flex items-center gap-1 rounded-md bg-neutral-subtle py-0.5 pr-1 pl-2 text-xs"
                >
                  {name}
                  {locked.has(valueId) ? (
                    <span className="pr-1" />
                  ) : (
                    <button
                      type="button"
                      aria-label={t('products.removeValue', { name })}
                      onClick={() => onRemoveValue(valueId)}
                      className="rounded p-0.5 text-muted-foreground transition-colors duration-150 hover:bg-foreground/10 hover:text-foreground"
                    >
                      <X className="size-3" aria-hidden />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        ) : null}
        <div className="flex max-w-md gap-2">
          <Input
            list={listId}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                void add();
              }
            }}
            placeholder={t('products.valuePlaceholder')}
            aria-label={t('products.optionValues')}
            maxLength={100}
            autoComplete="off"
            autoFocus
          />
          <datalist id={listId}>
            {values
              .filter((item) => item.isActive && !option.valueIds.includes(item.id))
              .map((item) => (
                <option key={item.id} value={item.name} />
              ))}
          </datalist>
          <Button onClick={() => void add()} disabled={pending || !text.trim()}>
            {t('common.add')}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          {hasLocked ? t('products.valueLocked') : t('products.valueHint')}
        </p>
      </div>

      <div className="flex justify-between gap-2">
        <Button
          variant="ghost"
          className="text-danger hover:text-danger"
          onClick={onRemove}
          disabled={hasLocked}
        >
          {t('products.optionRemove')}
        </Button>
        <Button variant="primary" onClick={onDone}>
          {t('products.optionDone')}
        </Button>
      </div>
    </div>
  );
}
