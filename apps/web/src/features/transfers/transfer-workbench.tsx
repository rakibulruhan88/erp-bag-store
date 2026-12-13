'use client';

import type { StockTransfer, TransferResolution } from '@bag-erp/shared';
import { TRANSFER_RESOLUTIONS, readCount } from '@bag-erp/shared';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormError } from '@/components/ui/form-error';
import { Input } from '@/components/ui/input';
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { explain } from '@/features/purchasing/explain';
import { browserApi } from '@/lib/browser-api';
import { cn } from '@/lib/cn';
import { formatMoney, formatNumber } from '@/lib/format';
import { announceTransferChange } from './transfer-notices';

type Mode = 'view' | 'dispatch' | 'receive';

const countOf = (text: string) => {
  const value = readCount(text) ?? Number.NaN;
  return Number.isInteger(value) && value >= 0 ? value : null;
};

/**
 * The items of a transfer, and the step the signed-in user can take on them:
 * count out what is handed over, or count in what arrived.
 */
export function TransferWorkbench({ transfer }: { transfer: StockTransfer }) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const mode: Mode = transfer.can.dispatch ? 'dispatch' : transfer.can.receive ? 'receive' : 'view';
  const [counts, setCounts] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      transfer.lines.map((line) => [
        line.variantId,
        // What arrives is counted, not assumed: receiving starts empty.
        mode === 'dispatch'
          ? String(Math.max(0, Math.min(line.requested, line.availableAtSource)))
          : '',
      ]),
    ),
  );
  const [note, setNote] = useState('');
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const seesCost = transfer.lines.some((line) => line.unitCost !== undefined);
  const notSentYet = transfer.status === 'REQUESTED' || transfer.status === 'APPROVED';
  const wasSent = transfer.status === 'DISPATCHED' || transfer.status === 'RECEIVED';
  const shown = (value: number | null) => (value === null ? '—' : formatNumber(value, locale));

  async function submit() {
    const lines = transfer.lines.map((line) => ({
      variantId: line.variantId,
      quantity: countOf(counts[line.variantId] ?? ''),
    }));
    const missing = transfer.lines.filter((_, index) => lines[index]?.quantity === null);
    if (missing.length > 0) {
      setFailure(
        t('transfers.countMissing', {
          names: missing
            .map((line) => [line.productName, line.variantLabel].filter(Boolean).join(' · '))
            .join(', '),
        }),
      );
      return;
    }
    const body = lines.map((line) => ({ variantId: line.variantId, quantity: line.quantity ?? 0 }));
    setPending(true);
    setFailure(null);
    try {
      const { data, error } =
        mode === 'dispatch'
          ? await browserApi.POST('/api/v1/stock-transfers/{id}/dispatch', {
              params: { path: { id: transfer.id } },
              body: { lines: body },
            })
          : await browserApi.POST('/api/v1/stock-transfers/{id}/receive', {
              params: { path: { id: transfer.id } },
              body: { lines: body, note: note.trim() || null },
            });
      if (data) {
        announceTransferChange();
        router.refresh();
        setPending(false);
        return;
      }
      setFailure(explain(t, error));
    } catch {
      setFailure(t('errors.UNEXPECTED'));
    }
    setPending(false);
  }

  return (
    <Card className="min-w-0 overflow-hidden">
      <div className="p-4 pb-3">
        <h2 className="text-sm font-semibold">
          {mode === 'dispatch'
            ? t('transfers.dispatchTitle')
            : mode === 'receive'
              ? t('transfers.receiveTitle')
              : t('transfers.items')}
        </h2>
        {mode !== 'view' ? (
          <p className="mt-1 text-muted-foreground">
            {mode === 'dispatch'
              ? t('transfers.dispatchHint', { place: transfer.from.name, to: transfer.to.name })
              : t('transfers.receiveHint', { place: transfer.to.name })}
          </p>
        ) : null}
        {mode === 'receive' ? (
          <Button
            size="sm"
            className="mt-2"
            onClick={() =>
              setCounts(
                Object.fromEntries(
                  transfer.lines.map((line) => [line.variantId, String(line.dispatched ?? 0)]),
                ),
              )
            }
          >
            {t('transfers.allArrived')}
          </Button>
        ) : null}
      </div>
      <Table>
        <TableHead>
          <Th>{t('stock.item')}</Th>
          <Th className="text-right">{t('transfers.requested')}</Th>
          {notSentYet ? (
            <Th className="text-right whitespace-nowrap">
              {t('transfers.available')}
              <span className="block text-xs font-normal">{transfer.from.name}</span>
            </Th>
          ) : null}
          {mode === 'dispatch' || wasSent ? (
            <Th className="text-right">{t('transfers.dispatched')}</Th>
          ) : null}
          {mode === 'receive' || transfer.status === 'RECEIVED' ? (
            <Th className="text-right">{t('transfers.received')}</Th>
          ) : null}
          {seesCost && wasSent ? <Th className="text-right">{t('transfers.costEach')}</Th> : null}
        </TableHead>
        <tbody>
          {transfer.lines.map((line) => {
            const label = [line.productName, line.variantLabel].filter(Boolean).join(' · ');
            const short =
              line.received !== null && line.dispatched !== null && line.received < line.dispatched;
            const input = (
              <Input
                inputMode="numeric"
                min={0}
                max={mode === 'dispatch' ? line.requested : (line.dispatched ?? 0)}
                value={counts[line.variantId] ?? ''}
                onChange={(event) =>
                  setCounts((all) => ({ ...all, [line.variantId]: event.target.value }))
                }
                aria-label={t('purchasing.quantityOf', { name: label })}
                className="ml-auto h-7 w-16 text-right tabular-nums"
              />
            );
            return (
              <Tr key={line.variantId}>
                <Td className="min-w-32 align-middle">
                  {line.productName}
                  <span className="block text-xs text-muted-foreground">
                    {line.variantLabel || t('stock.single')} ·{' '}
                    <span lang="en" className="whitespace-nowrap tabular-nums">
                      {line.sku}
                    </span>
                  </span>
                </Td>
                <Td className="text-right align-middle tabular-nums">{shown(line.requested)}</Td>
                {notSentYet ? (
                  <Td
                    className={cn(
                      'text-right align-middle tabular-nums',
                      line.availableAtSource < line.requested && 'text-danger',
                    )}
                  >
                    {shown(line.availableAtSource)}
                  </Td>
                ) : null}
                {mode === 'dispatch' ? (
                  <Td className="text-right align-middle">{input}</Td>
                ) : wasSent ? (
                  <Td className="text-right align-middle tabular-nums">{shown(line.dispatched)}</Td>
                ) : null}
                {mode === 'receive' ? (
                  <Td className="text-right align-middle">{input}</Td>
                ) : transfer.status === 'RECEIVED' ? (
                  <Td
                    className={cn(
                      'text-right align-middle tabular-nums',
                      short && 'font-medium text-danger',
                    )}
                  >
                    {shown(line.received)}
                  </Td>
                ) : null}
                {seesCost && wasSent ? (
                  <Td className="text-right align-middle whitespace-nowrap tabular-nums">
                    {line.unitCost ? formatMoney(line.unitCost, locale) : '—'}
                  </Td>
                ) : null}
              </Tr>
            );
          })}
        </tbody>
      </Table>
      {mode !== 'view' ? (
        <div className="space-y-3 border-t border-border p-4">
          {failure ? <FormError>{failure}</FormError> : null}
          {mode === 'receive' ? (
            <label className="block space-y-1">
              <span className="block">{t('transfers.receiveNote')}</span>
              <Textarea
                value={note}
                onChange={(event) => setNote(event.target.value)}
                maxLength={500}
                rows={2}
              />
            </label>
          ) : null}
          <div className="flex justify-end">
            <Button
              variant="primary"
              className="min-w-24"
              onClick={() => void submit()}
              disabled={pending}
            >
              {mode === 'dispatch'
                ? pending
                  ? t('transfers.dispatching')
                  : t('transfers.dispatch')
                : pending
                  ? t('transfers.receiving')
                  : t('transfers.receive')}
            </Button>
          </div>
        </div>
      ) : null}
    </Card>
  );
}

/** Says what became of goods sent but not received; moves stock as chosen. */
export function ResolveCard({ transfer }: { transfer: StockTransfer }) {
  const t = useTranslations();
  const router = useRouter();
  const [choice, setChoice] = useState<TransferResolution | null>(null);
  const [note, setNote] = useState('');
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const missing = transfer.lines.reduce(
    (sum, line) => sum + Math.max(0, (line.dispatched ?? 0) - (line.received ?? 0)),
    0,
  );

  async function submit() {
    if (!choice) {
      setFailure(t('transfers.chooseResolution'));
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      const { data, error } = await browserApi.POST('/api/v1/stock-transfers/{id}/resolve', {
        params: { path: { id: transfer.id } },
        body: { resolution: choice, note: note.trim() || null },
      });
      if (data) {
        announceTransferChange();
        router.refresh();
        setPending(false);
        return;
      }
      setFailure(explain(t, error));
    } catch {
      setFailure(t('errors.UNEXPECTED'));
    }
    setPending(false);
  }

  const placeOf = (resolution: TransferResolution) =>
    resolution === 'BACK_TO_SOURCE' ? transfer.from.name : transfer.to.name;

  return (
    <Card className="space-y-3 p-4">
      <div>
        <h2 className="text-sm font-semibold">{t('transfers.resolveTitle', { count: missing })}</h2>
        <p className="mt-1 text-muted-foreground">{t('transfers.resolveHint')}</p>
      </div>
      {failure ? <FormError>{failure}</FormError> : null}
      <fieldset className="space-y-1.5">
        {TRANSFER_RESOLUTIONS.map((resolution) => (
          <label
            key={resolution}
            className={cn(
              'flex cursor-pointer items-center gap-2.5 rounded-md border px-3 py-2',
              'transition-colors duration-150 ease-standard',
              choice === resolution
                ? 'border-foreground bg-surface-muted'
                : 'border-border hover:bg-surface-muted',
            )}
          >
            <input
              type="radio"
              name="resolution"
              value={resolution}
              checked={choice === resolution}
              onChange={() => setChoice(resolution)}
              className="accent-foreground"
            />
            {t(`transfers.resolutions.${resolution}`, { place: placeOf(resolution) })}
          </label>
        ))}
      </fieldset>
      <label className="block space-y-1">
        <span className="block">{t('transfers.note')}</span>
        <Textarea
          value={note}
          onChange={(event) => setNote(event.target.value)}
          maxLength={500}
          rows={2}
        />
      </label>
      <div className="flex justify-end">
        <Button
          variant="primary"
          className="min-w-24"
          onClick={() => void submit()}
          disabled={pending}
        >
          {pending ? t('transfers.resolving') : t('transfers.resolve')}
        </Button>
      </div>
    </Card>
  );
}

/** Approves a standard transfer, so the source can send it. */
export function ApproveTransferButton({ transferId }: { transferId: string }) {
  const t = useTranslations();
  const router = useRouter();
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  async function approve() {
    setPending(true);
    setFailure(null);
    try {
      const { data, error } = await browserApi.POST('/api/v1/stock-transfers/{id}/approve', {
        params: { path: { id: transferId } },
      });
      if (data) {
        announceTransferChange();
        router.refresh();
      } else {
        setFailure(explain(t, error));
      }
    } catch {
      setFailure(t('errors.UNEXPECTED'));
    }
    setPending(false);
  }
  return (
    <span className="flex items-center gap-2">
      {failure ? <span className="text-danger">{failure}</span> : null}
      <Button
        variant="primary"
        className="min-w-24"
        onClick={() => void approve()}
        disabled={pending}
      >
        {pending ? t('transfers.approving') : t('transfers.approve')}
      </Button>
    </span>
  );
}
