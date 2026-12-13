'use client';

import {
  cleanAmount,
  variantLabel,
  type StockLocation,
  type VariantSearchHit,
  readCount,
} from '@bag-erp/shared';
import { X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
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
import { useLeaveGuard } from '@/lib/use-leave-guard';
import { explain } from './explain';

interface Line {
  variantId: string;
  name: string;
  kind: string;
  sku: string;
  quantity: string;
  unitCost: string;
}

const COST = /^\d{1,13}(\.\d{1,4})?$/;
const quantityOf = (text: string) => {
  const value = readCount(text);
  return value !== null && value > 0 ? value : 0;
};

/** Finished bags from the factory into stock; the cost to make them, for those who see costs. */
export function ProductionForm({
  locations,
  seesCost,
}: {
  locations: StockLocation[];
  seesCost: boolean;
}) {
  const t = useTranslations();
  const router = useRouter();
  const [location, setLocation] = useState(locations[0]?.id ?? '');
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<Line[]>([]);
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
              unitCost: '',
            },
          ],
    );
  }
  const change = (variantId: string, patch: Partial<Line>) =>
    setLines((list) =>
      list.map((line) => (line.variantId === variantId ? { ...line, ...patch } : line)),
    );

  async function submit() {
    const chosen = lines.filter((line) => quantityOf(line.quantity) > 0);
    const badCost = chosen.some(
      (line) => line.unitCost.trim() !== '' && !COST.test(cleanAmount(line.unitCost)),
    );
    if (!location || chosen.length === 0 || badCost) {
      setFailure(t('production.incomplete'));
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      const { data, error } = await browserApi.POST('/api/v1/production-receipts', {
        body: {
          locationId: location,
          note: note.trim() || null,
          lines: chosen.map((line) => ({
            variantId: line.variantId,
            quantity: quantityOf(line.quantity),
            unitCost: seesCost && line.unitCost.trim() ? cleanAmount(line.unitCost) : null,
          })),
        },
      });
      if (data) {
        router.push(`/production/${data.id}`);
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
          <h2 className="text-sm font-semibold">{t('production.itemsTitle')}</h2>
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
              <Th className="text-right">{t('purchasing.quantity')}</Th>
              {seesCost ? <Th className="text-right">{t('production.costEach')}</Th> : null}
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
                    {seesCost ? (
                      <Td className="text-right align-middle">
                        <Input
                          inputMode="decimal"
                          value={line.unitCost}
                          placeholder={t('production.costUnknown')}
                          onChange={(event) =>
                            change(line.variantId, { unitCost: event.target.value })
                          }
                          aria-label={t('production.costOf', { name: label })}
                          className="ml-auto h-7 w-24 text-right tabular-nums"
                        />
                      </Td>
                    ) : null}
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
            <span className="block">{t('production.putInto')}</span>
            <Select value={location} onChange={(event) => setLocation(event.target.value)}>
              {locations.map((place) => (
                <option key={place.id} value={place.id}>
                  {place.name}
                </option>
              ))}
            </Select>
          </label>
          <label className="block space-y-1">
            <span className="block">{t('purchasing.note')}</span>
            <Textarea
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={500}
              rows={2}
            />
          </label>
          <p className="text-xs text-muted-foreground">
            {seesCost ? t('production.costHint') : t('production.noCostHint')}
          </p>
        </Card>
        <Button
          variant="primary"
          className="w-full"
          onClick={() => void submit()}
          disabled={pending}
        >
          {pending ? t('common.saving') : t('production.putIntoStock')}
        </Button>
      </div>
    </div>
  );
}
