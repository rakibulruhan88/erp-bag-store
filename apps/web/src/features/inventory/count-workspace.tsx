'use client';

import { readCount } from '@bag-erp/shared';
import type { StockCount, StockCountLine, VariantSearchHit } from '@bag-erp/shared';
import { X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { ConfirmButton } from '@/components/ui/confirm-button';
import { FormError } from '@/components/ui/form-error';
import { Input } from '@/components/ui/input';
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table';
import { VariantSearchBox } from '@/features/catalog/variant-search-box';
import { errorKeyOf, type ErrorKey } from '@/lib/api-error';
import { browserApi } from '@/lib/browser-api';
import { cn } from '@/lib/cn';
import { formatNumber } from '@/lib/format';
import { CountSheetCard } from '@/features/sheets/count-sheet-card';
import { AdjustmentStatusBadge } from './adjustment-status';

/** How long after the last change the count is read again, for others' scans. */
const REFRESH_AFTER_MS = 1200;

/**
 * Counting a location. Each scan adds one to that item at once, so the
 * scanner never waits; the whole count is read back a moment later, which
 * also brings in what others scanned on their devices.
 */
export function CountWorkspace({ initial }: { initial: StockCount }) {
  const t = useTranslations();
  const locale = useLocale();
  const format = useFormatter();
  const router = useRouter();
  const [count, setCount] = useState(initial);
  const [lastScan, setLastScan] = useState<StockCountLine | null>(null);
  const [failure, setFailure] = useState<ErrorKey | null>(null);
  const [onlyDifferences, setOnlyDifferences] = useState(false);
  const [zeroUncounted, setZeroUncounted] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const scanBox = useRef<HTMLInputElement>(null);

  useEffect(() => () => clearTimeout(timer.current), []);

  const editable = count.canEdit;
  const n = (value: number) => formatNumber(value, locale);
  const signed = (value: number) =>
    value > 0 ? `+${n(value)}` : value < 0 ? `−${n(-value)}` : n(0);

  async function reload() {
    const { data } = await browserApi.GET('/api/v1/inventory/counts/{id}', {
      params: { path: { id: count.id } },
    });
    if (data) {
      setCount(data);
    }
  }

  function reloadSoon() {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void reload(), REFRESH_AFTER_MS);
  }

  /** Puts the changed line at the top, where the person counting looks. */
  function applyLine(line: StockCountLine) {
    setCount((current) => ({
      ...current,
      items: [line, ...current.items.filter((item) => item.variantId !== line.variantId)],
    }));
  }

  async function run(action: () => Promise<{ error?: unknown; ok: boolean }>) {
    setFailure(null);
    try {
      const { ok, error } = await action();
      if (!ok) {
        setFailure(errorKeyOf(error));
        return false;
      }
      reloadSoon();
      return true;
    } catch {
      setFailure('UNEXPECTED');
      return false;
    }
  }

  async function scan(hit: VariantSearchHit) {
    await run(async () => {
      const { data, error } = await browserApi.POST('/api/v1/inventory/counts/{id}/scan', {
        params: { path: { id: count.id } },
        body: { variantId: hit.id, add: 1 },
      });
      if (data) {
        applyLine(data);
        setLastScan(data);
      }
      return { ok: Boolean(data), error };
    });
  }

  async function setCounted(variantId: string, countedQty: number) {
    await run(async () => {
      const { data, error } = await browserApi.PUT(
        '/api/v1/inventory/counts/{id}/items/{variantId}',
        { params: { path: { id: count.id, variantId } }, body: { countedQty } },
      );
      if (data) {
        applyLine(data);
      }
      return { ok: Boolean(data), error };
    });
  }

  async function remove(variantId: string) {
    await run(async () => {
      const { error, response } = await browserApi.DELETE(
        '/api/v1/inventory/counts/{id}/items/{variantId}',
        { params: { path: { id: count.id, variantId } } },
      );
      if (response.ok) {
        setCount((current) => ({
          ...current,
          items: current.items.filter((item) => item.variantId !== variantId),
        }));
      }
      return { ok: response.ok, error };
    });
  }

  async function finish(kind: 'submit' | 'cancel'): Promise<string | void> {
    try {
      const { data, error } =
        kind === 'submit'
          ? await browserApi.POST('/api/v1/inventory/counts/{id}/submit', {
              params: { path: { id: count.id } },
              body: { zeroUncounted },
            })
          : await browserApi.POST('/api/v1/inventory/counts/{id}/cancel', {
              params: { path: { id: count.id } },
            });
      if (data) {
        clearTimeout(timer.current);
        setCount(data);
        router.refresh();
        return;
      }
      return t(`errors.${errorKeyOf(error)}`);
    } catch {
      return t('errors.UNEXPECTED');
    }
  }

  const differences = count.items.filter((item) => item.difference !== 0);
  const shown = onlyDifferences ? differences : count.items;
  const units = count.items.reduce((sum, item) => sum + item.countedQty, 0);
  const net = count.items.reduce((sum, item) => sum + item.difference, 0);
  const open = count.status === 'OPEN';

  return (
    <div className="grid items-start gap-4 lg:grid-cols-main-aside">
      <div className="min-w-0 space-y-4">
        {editable ? (
          <Card className="space-y-2 p-4">
            <h2 className="text-sm font-semibold">{t('counts.scanTitle')}</h2>
            <VariantSearchBox
              onPick={(hit) => void scan(hit)}
              placeholder={t('counts.scanPlaceholder')}
              inputRef={scanBox}
              autoFocus
            />
            {failure ? <FormError>{t(`errors.${failure}`)}</FormError> : null}
            {lastScan && !failure ? (
              <p role="status" className="animate-fade-in text-muted-foreground">
                {t('counts.lastScan', {
                  name: [lastScan.productName, lastScan.variantLabel].filter(Boolean).join(' · '),
                  count: n(lastScan.countedQty),
                })}
              </p>
            ) : null}
          </Card>
        ) : null}

        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 p-4 pb-3">
            <h2 className="text-sm font-semibold">{t('counts.linesTitle')}</h2>
            <Checkbox
              label={t('counts.onlyDifferences')}
              checked={onlyDifferences}
              onChange={(event) => setOnlyDifferences(event.target.checked)}
            />
          </div>
          {shown.length === 0 ? (
            <p className="border-t border-border px-4 py-8 text-center text-muted-foreground">
              {onlyDifferences ? t('counts.noDifferencesYet') : t('counts.emptyLines')}
            </p>
          ) : (
            <Table>
              <TableHead>
                <Th>{t('stock.item')}</Th>
                <Th className="text-right">{t('counts.counted')}</Th>
                <Th className="text-right">
                  {open ? t('counts.systemNow') : t('counts.systemAtSubmit')}
                </Th>
                <Th className="text-right">{t('counts.difference')}</Th>
                {editable ? <Th /> : null}
              </TableHead>
              <tbody>
                {shown.map((item) => {
                  const label = [item.productName, item.variantLabel].filter(Boolean).join(' · ');
                  return (
                    <Tr key={item.variantId}>
                      <Td className="align-middle">
                        {item.productName}
                        <span className="block text-xs text-muted-foreground">
                          {item.variantLabel || t('stock.single')} ·{' '}
                          <span lang="en" className="whitespace-nowrap tabular-nums">
                            {item.sku}
                          </span>
                        </span>
                      </Td>
                      <Td className="text-right align-middle">
                        {editable ? (
                          <CountedInput
                            key={`${item.variantId}-${item.countedQty}`}
                            value={item.countedQty}
                            label={t('counts.countedOf', { name: label })}
                            onCommit={(value) => void setCounted(item.variantId, value)}
                            onDone={() => scanBox.current?.focus()}
                          />
                        ) : (
                          <span className="tabular-nums">{n(item.countedQty)}</span>
                        )}
                      </Td>
                      <Td className="text-right align-middle tabular-nums">
                        {n(item.expectedQty)}
                      </Td>
                      <Td
                        className={cn(
                          'text-right align-middle font-medium tabular-nums',
                          item.difference > 0 && 'text-success',
                          item.difference < 0 && 'text-danger',
                          item.difference === 0 && 'font-normal text-muted-foreground',
                        )}
                      >
                        {signed(item.difference)}
                      </Td>
                      {editable ? (
                        <Td className="w-0 align-middle">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-7"
                            aria-label={t('counts.removeLine', { name: label })}
                            onClick={() => void remove(item.variantId)}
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
      </div>

      <div className="min-w-0 space-y-4">
        <Card className="p-4">
          <h2 className="mb-3 text-sm font-semibold">{t('counts.summaryTitle')}</h2>
          <dl className="divide-y divide-border">
            <Row term={t('counts.items')} value={n(count.items.length)} />
            <Row term={t('counts.units')} value={n(units)} />
            <Row term={t('counts.differences')} value={n(differences.length)} />
            <Row term={t('counts.net')} value={signed(net)} />
            {count.uncounted ? (
              <Row
                term={t('counts.uncounted')}
                value={t('counts.uncountedValue', {
                  lines: n(count.uncounted.lines),
                  units: n(count.uncounted.units),
                })}
              />
            ) : null}
          </dl>
        </Card>

        {editable ? (
          <CountSheetCard
            countId={count.id}
            locationId={count.location.id}
            onApplied={() => void reload()}
          />
        ) : null}

        {editable ? (
          <Card className="space-y-3 p-4">
            <h2 className="text-sm font-semibold">{t('counts.finishTitle')}</h2>
            <p className="text-muted-foreground">{t('counts.finishHint')}</p>
            <Checkbox
              label={t('counts.zeroUncounted')}
              checked={zeroUncounted}
              onChange={(event) => setZeroUncounted(event.target.checked)}
            />
            {zeroUncounted ? (
              <p className="text-xs text-warning">{t('counts.zeroUncountedWarning')}</p>
            ) : null}
            <ConfirmButton
              variant="primary"
              className="w-full"
              label={t('counts.submit')}
              title={t('counts.submitTitle')}
              description={
                zeroUncounted && count.uncounted
                  ? t('counts.submitDescriptionZero', {
                      lines: n(count.uncounted.lines),
                      units: n(count.uncounted.units),
                    })
                  : t('counts.submitDescription')
              }
              confirmLabel={t('counts.submit')}
              onConfirm={() => finish('submit')}
            />
            <ConfirmButton
              danger
              variant="ghost"
              className="w-full"
              label={t('counts.cancel')}
              title={t('counts.cancelTitle')}
              description={t('counts.cancelDescription')}
              confirmLabel={t('counts.cancel')}
              onConfirm={() => finish('cancel')}
            />
          </Card>
        ) : null}

        <Card className="p-4">
          <h2 className="mb-3 text-sm font-semibold">{t('counts.detailsTitle')}</h2>
          <dl className="space-y-2.5">
            <Fact term={t('stock.location')}>{count.location.name}</Fact>
            {count.note ? <Fact term={t('counts.noteLabel')}>{count.note}</Fact> : null}
            <Fact term={t('counts.startedBy')}>
              {count.startedBy?.fullName ?? '—'}
              <span className="block text-xs text-muted-foreground">
                {format.dateTime(new Date(count.startedAt), {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })}
              </span>
            </Fact>
            {count.submittedAt ? (
              <Fact term={t('counts.submittedBy')}>
                {count.submittedBy?.fullName ?? '—'}
                <span className="block text-xs text-muted-foreground">
                  {format.dateTime(new Date(count.submittedAt), {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
                </span>
              </Fact>
            ) : null}
            {count.status === 'SUBMITTED' ? (
              <Fact term={t('counts.adjustment')}>
                {count.adjustment ? (
                  <span className="flex items-center gap-2">
                    <Link
                      href={`/inventory/adjustments/${count.adjustment.id}`}
                      lang="en"
                      className="tabular-nums text-link hover:underline"
                    >
                      {count.adjustment.number}
                    </Link>
                    <AdjustmentStatusBadge status={count.adjustment.status} />
                  </span>
                ) : (
                  t('counts.noDifferences')
                )}
              </Fact>
            ) : null}
          </dl>
          {count.status === 'SUBMITTED' && count.adjustment?.status === 'PENDING' ? (
            <p className="mt-3 text-xs text-muted-foreground">{t('counts.awaitingApproval')}</p>
          ) : null}
        </Card>
      </div>
    </div>
  );
}

/** The counted number, saved when the field is left or Enter is pressed. */
function CountedInput({
  value,
  label,
  onCommit,
  onDone,
}: {
  value: number;
  label: string;
  onCommit: (value: number) => void;
  /** After Enter: back to the scan box, so the next scan is not lost. */
  onDone: () => void;
}) {
  const [text, setText] = useState(String(value));
  const commit = () => {
    const next = readCount(text);
    if (next !== null && next !== value) {
      onCommit(next);
    } else {
      setText(String(value));
    }
  };
  return (
    <Input
      inputMode="numeric"
      min={0}
      value={text}
      onChange={(event) => setText(event.target.value)}
      onBlur={commit}
      onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          commit();
          onDone();
        }
      }}
      aria-label={label}
      className="ml-auto h-7 w-20 text-right tabular-nums"
    />
  );
}

function Row({ term, value }: { term: string; value: string }) {
  return (
    <div className="flex justify-between gap-3 py-1.5">
      <dt>{term}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}

function Fact({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{term}</dt>
      <dd>{children}</dd>
    </div>
  );
}
