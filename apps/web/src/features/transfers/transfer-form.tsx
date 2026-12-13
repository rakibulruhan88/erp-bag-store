'use client';

import {
  variantLabel,
  type StockLocation,
  type VariantSearchHit,
  readCount,
} from '@bag-erp/shared';
import { X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormError } from '@/components/ui/form-error';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { VariantSearchBox } from '@/features/catalog/variant-search-box';
import { explain } from '@/features/purchasing/explain';
import { browserApi } from '@/lib/browser-api';
import { formatNumber } from '@/lib/format';
import { useLeaveGuard } from '@/lib/use-leave-guard';

interface Line {
  variantId: string;
  name: string;
  kind: string;
  sku: string;
  quantity: string;
}

const quantityOf = (text: string) => {
  const value = readCount(text);
  return value !== null && value > 0 ? value : 0;
};

/** A planned transfer: from one place to another, with what to move. */
export function TransferForm({
  locations,
  defaultFrom,
  defaultTo,
  approvesFrom,
}: {
  locations: StockLocation[];
  defaultFrom: string;
  defaultTo: string;
  /** Places this user approves transfers out of: asking there approves at once. */
  approvesFrom: string[] | 'all';
}) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState(defaultTo);
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<Line[]>([]);
  const [available, setAvailable] = useState<Record<string, number>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  // Anything typed or scanned here is lost on leaving, so leaving asks first.
  const [touched, setTouched] = useState(false);
  const leaveGuard = useLeaveGuard(touched && !pending);

  const variantIds = lines.map((line) => line.variantId).join(',');
  useEffect(() => {
    if (!from || !variantIds) {
      return;
    }
    let current = true;
    void browserApi
      .GET('/api/v1/inventory/quantities', {
        params: { query: { locationId: from, variantIds } },
      })
      .then(({ data }) => {
        if (current && data) {
          setAvailable(data.quantities);
        }
      });
    return () => {
      current = false;
    };
  }, [from, variantIds]);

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
            },
          ],
    );
  }

  async function submit() {
    const chosen = lines.filter((line) => quantityOf(line.quantity) > 0);
    if (from && from === to) {
      setFailure(t('transfers.samePlace'));
      return;
    }
    if (!from || !to || chosen.length === 0) {
      setFailure(t('transfers.incomplete'));
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      const { data, error } = await browserApi.POST('/api/v1/stock-transfers', {
        body: {
          kind: 'STANDARD',
          fromLocationId: from,
          toLocationId: to,
          note: note.trim() || null,
          lines: chosen.map((line) => ({
            variantId: line.variantId,
            quantity: quantityOf(line.quantity),
          })),
        },
      });
      if (data) {
        router.push(`/transfers/${data.id}`);
        router.refresh();
        return;
      }
      setFailure(explain(t, error));
    } catch {
      setFailure(t('errors.UNEXPECTED'));
    }
    setPending(false);
  }

  const fromName = locations.find((place) => place.id === from)?.name ?? '';
  const approvesHere = approvesFrom === 'all' || approvesFrom.includes(from);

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
          <h2 className="text-sm font-semibold">{t('transfers.items')}</h2>
          <VariantSearchBox onPick={add} placeholder={t('purchasing.searchItems')} autoFocus />
        </div>
        {lines.length === 0 ? (
          <p className="border-t border-border px-4 py-8 text-center text-muted-foreground">
            {t('purchasing.noLines')}
          </p>
        ) : (
          <Table>
            <TableHead>
              <Th>{t('stock.item')}</Th>
              <Th className="text-right">
                {t('transfers.available')}
                <span className="block text-xs font-normal">{fromName}</span>
              </Th>
              <Th className="text-right">{t('purchasing.quantity')}</Th>
              <Th />
            </TableHead>
            <tbody>
              {lines.map((line) => {
                const label = [line.name, line.kind].filter(Boolean).join(' · ');
                const there = available[line.variantId] ?? 0;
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
                    <Td
                      className={
                        quantityOf(line.quantity) > there
                          ? 'text-right align-middle text-danger tabular-nums'
                          : 'text-right align-middle tabular-nums'
                      }
                    >
                      {formatNumber(there, locale)}
                    </Td>
                    <Td className="text-right align-middle">
                      <Input
                        inputMode="numeric"
                        min={1}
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
            <span className="block">{t('transfers.formFrom')}</span>
            <Select value={from} onChange={(event) => setFrom(event.target.value)}>
              {locations.map((place) => (
                <option key={place.id} value={place.id}>
                  {place.name}
                </option>
              ))}
            </Select>
          </label>
          <label className="block space-y-1">
            <span className="block">{t('transfers.formTo')}</span>
            <Select value={to} onChange={(event) => setTo(event.target.value)}>
              {locations.map((place) => (
                <option key={place.id} value={place.id}>
                  {place.name}
                </option>
              ))}
            </Select>
          </label>
          <label className="block space-y-1">
            <span className="block">{t('transfers.note')}</span>
            <Textarea
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={500}
              rows={2}
            />
          </label>
          {approvesHere ? (
            <p className="text-xs text-muted-foreground">{t('transfers.approvedOnAsk')}</p>
          ) : null}
        </Card>
        <Button
          variant="primary"
          className="w-full"
          onClick={() => void submit()}
          disabled={pending}
        >
          {pending ? t('transfers.asking') : t('transfers.askForIt')}
        </Button>
      </div>
    </div>
  );
}
