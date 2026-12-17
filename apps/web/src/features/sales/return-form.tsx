'use client';

import {
  addMoney,
  compareMoney,
  isZeroMoney,
  MONEY_METHODS,
  type MoneyMethod,
  readCount,
  returnValue,
  type Sale,
  type SaleApproval,
  subtractMoney,
  toLatinDigits,
} from '@bag-erp/shared';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { FormError } from '@/components/ui/form-error';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Table, TableHead, Td, Th, Tr } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { explain } from '@/features/purchasing/explain';
import { browserApi } from '@/lib/browser-api';
import { cn } from '@/lib/cn';
import { formatMoney, formatNumber } from '@/lib/format';
import { useLeaveGuard } from '@/lib/use-leave-guard';
import { RemoteApproval } from '@/features/approvals/remote-approval';

type Place = { id: string; code: string; name: string };
type Mode = 'refund' | 'exchange' | 'account';

/**
 * Takes goods back from one sale. Each line shows what is left to bring back
 * and what a piece is worth (its share of what was paid, as the API counts
 * it). The whole worth then goes one way: money back, an exchange slip, or
 * off what the customer owes, with any part beyond what they owe paid back.
 */
export function ReturnForm({
  sale,
  stores,
  lateAlone,
  balance,
}: {
  sale: Sale;
  stores: Place[];
  /** Stores where this user may take a late return without a manager. */
  lateAlone: string[] | 'all';
  /** What the sale's customer owes now; `null` without a customer. */
  balance: string | null;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const money = (value: string) => formatMoney(value, locale);
  const owes = balance !== null && compareMoney(balance, '0') > 0 ? balance : null;

  const [counts, setCounts] = useState<Record<string, string>>({});
  const [storeId, setStoreId] = useState(
    stores.find((store) => store.id === sale.location.id)?.id ?? stores[0]?.id ?? '',
  );
  const [mode, setMode] = useState<Mode>(owes ? 'account' : 'refund');
  const [method, setMethod] = useState<MoneyMethod>('CASH');
  const [reference, setReference] = useState('');
  const [reason, setReason] = useState('');
  const [username, setUsername] = useState('');
  const [pin, setPin] = useState('');
  /** An approval given by a manager elsewhere, for exactly this return. */
  const [remote, setRemote] = useState<{ requestId: string; name: string } | null>(null);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [key] = useState(() => crypto.randomUUID());

  const late = sale.age.lateForReturn;
  const needsManager = late && lateAlone !== 'all' && !lateAlone.includes(storeId);

  const lines = useMemo(
    () =>
      sale.lines.map((line) => {
        const left = line.quantity - line.returned.quantity;
        const text = counts[line.saleLineId] ?? '';
        const count = text.trim() === '' ? 0 : readCount(text);
        const valid = count !== null && count <= left;
        return {
          line,
          left,
          text,
          count: valid ? (count ?? 0) : 0,
          bad: !valid,
          worth:
            valid && count ? returnValue(line.share, line.quantity, line.returned, count) : '0.00',
        };
      }),
    [sale.lines, counts],
  );
  const worth = addMoney('0', ...lines.map((row) => row.worth));
  const chosen = lines.filter((row) => row.count > 0);
  const anyBad = lines.some((row) => row.bad);
  const nothingLeft = lines.every((row) => row.left === 0);
  const toAccount =
    mode === 'account' && owes ? (compareMoney(owes, worth) < 0 ? owes : worth) : '0.00';
  const exchange = mode === 'exchange' ? worth : '0.00';
  const refund = subtractMoney(subtractMoney(worth, toAccount), exchange);
  const touched = chosen.length > 0 || reason.trim() !== '';

  /** The return as the API takes it, to make it or to ask a manager about it. */
  function body(approval: SaleApproval | null) {
    return {
      idempotencyKey: key,
      saleId: sale.id,
      locationId: storeId,
      lines: chosen.map((row) => ({ saleLineId: row.line.saleLineId, quantity: row.count })),
      toAccount,
      refund: isZeroMoney(refund)
        ? null
        : { method, amount: refund, reference: reference.trim() || null },
      exchange,
      reason: reason.trim() || null,
      approval,
    };
  }
  const leaveGuard = useLeaveGuard(touched && !pending);

  async function submit() {
    if (chosen.length === 0 || anyBad) {
      setFailure(t('returns.nothingChosen'));
      return;
    }
    if (late && reason.trim() === '') {
      setFailure(t('errors.RETURN_REASON_REQUIRED'));
      return;
    }
    if (needsManager && !remote && (username.trim() === '' || !/^\d{4,6}$/.test(pin))) {
      setFailure(t('errors.RETURN_LATE'));
      return;
    }
    setPending(true);
    setFailure(null);
    const approval = !needsManager
      ? null
      : remote
        ? { requestId: remote.requestId }
        : { username: username.trim(), pin };
    const { data, error } = await browserApi.POST('/api/v1/sale-returns', {
      body: body(approval),
    });
    if (data) {
      router.push(`/sale-returns/${data.id}`);
      return;
    }
    setPending(false);
    setFailure(explain(t, error));
  }

  if (sale.status === 'VOIDED' || nothingLeft) {
    return (
      <Card className="p-6 text-center text-muted-foreground">
        {sale.status === 'VOIDED' ? t('returns.voided') : t('returns.nothingLeft')}
      </Card>
    );
  }

  const modes: Mode[] = owes ? ['account', 'refund', 'exchange'] : ['refund', 'exchange'];

  return (
    <form
      className="grid items-start gap-4 lg:grid-cols-main-aside"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      {leaveGuard}
      <Card className="min-w-0 overflow-hidden">
        <Table>
          <TableHead>
            <Th>{t('returns.item')}</Th>
            <Th className="text-right">{t('returns.sold')}</Th>
            <Th className="text-right">{t('returns.before')}</Th>
            <Th className="text-right">{t('returns.bringBack')}</Th>
            <Th className="text-right">{t('returns.worth')}</Th>
          </TableHead>
          <tbody>
            {lines.map((row) => (
              <Tr key={row.line.saleLineId}>
                <Td>
                  {row.line.productName}
                  <span className="block text-xs text-muted-foreground">
                    {row.line.variantLabel || t('stock.single')}{' '}
                    <span lang="en" className="whitespace-nowrap tabular-nums">
                      {row.line.sku}
                    </span>
                  </span>
                </Td>
                <Td className="text-right tabular-nums">
                  {formatNumber(row.line.quantity, locale)}
                </Td>
                <Td className="text-right tabular-nums text-muted-foreground">
                  {row.line.returned.quantity > 0
                    ? formatNumber(row.line.returned.quantity, locale)
                    : '—'}
                </Td>
                <Td className="text-right">
                  {row.left > 0 ? (
                    <span className="inline-flex items-center gap-1.5">
                      <Input
                        inputMode="numeric"
                        value={row.text}
                        placeholder="0"
                        aria-invalid={row.bad || undefined}
                        aria-label={`${row.line.productName}: ${t('returns.bringBack')}`}
                        onChange={(event) =>
                          setCounts((all) => ({
                            ...all,
                            [row.line.saleLineId]: event.target.value,
                          }))
                        }
                        className={cn(
                          'h-8 w-16 text-right tabular-nums',
                          row.bad && 'border-critical',
                        )}
                      />
                      <span className="w-10 text-left text-xs text-muted-foreground tabular-nums">
                        / {formatNumber(row.left, locale)}
                      </span>
                    </span>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </Td>
                <Td className="text-right whitespace-nowrap tabular-nums">
                  {row.count > 0 ? money(row.worth) : '—'}
                </Td>
              </Tr>
            ))}
          </tbody>
        </Table>
        <div className="flex items-center justify-between gap-3 border-t border-border p-4">
          <Button
            type="button"
            size="sm"
            onClick={() =>
              setCounts(
                Object.fromEntries(
                  lines
                    .filter((row) => row.left > 0)
                    .map((row) => [row.line.saleLineId, String(row.left)]),
                ),
              )
            }
          >
            {t('returns.allBack')}
          </Button>
          <div className="text-right tabular-nums">
            <span className="block text-xs text-muted-foreground">{t('returns.goodsWorth')}</span>
            <span className="text-xl font-semibold">{money(worth)}</span>
          </div>
        </div>
      </Card>

      <div className="min-w-0 space-y-4">
        <Card className="space-y-3 p-4">
          <label className="block space-y-1">
            <span className="block text-control">{t('returns.store')}</span>
            <Select value={storeId} onChange={(event) => setStoreId(event.target.value)}>
              {stores.map((store) => (
                <option key={store.id} value={store.id}>
                  {store.name}
                </option>
              ))}
            </Select>
          </label>
        </Card>

        <Card className="space-y-3 p-4">
          <h2 className="text-sm font-semibold">{t('returns.howTitle')}</h2>
          <div
            role="radiogroup"
            aria-label={t('returns.howTitle')}
            className={cn('grid gap-1', modes.length === 3 ? 'grid-cols-3' : 'grid-cols-2')}
          >
            {modes.map((option) => (
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={mode === option}
                onClick={() => setMode(option)}
                className={cn(
                  'min-h-11 rounded-md px-2 py-1 text-control leading-tight font-medium md:min-h-9 transition-colors duration-150 ease-standard',
                  mode === option
                    ? 'bg-accent text-accent-foreground'
                    : 'bg-surface-muted text-foreground hover:bg-surface-hover',
                )}
              >
                {t(
                  option === 'account'
                    ? 'returns.toAccount'
                    : option === 'refund'
                      ? 'returns.refund'
                      : 'returns.exchange',
                )}
              </button>
            ))}
          </div>
          {owes ? (
            <p className="text-xs text-muted-foreground tabular-nums">
              {t('returns.owesNow', { amount: money(owes) })}
            </p>
          ) : null}
          {mode === 'exchange' ? (
            <p className="text-xs text-muted-foreground">{t('returns.exchangeHint')}</p>
          ) : null}

          <dl className="space-y-1.5 border-t border-border pt-3 tabular-nums">
            {!isZeroMoney(toAccount) ? (
              <Amount term={t('returns.toAccount')} value={money(toAccount)} />
            ) : null}
            {!isZeroMoney(exchange) ? (
              <Amount term={t('returns.exchange')} value={money(exchange)} />
            ) : null}
            {!isZeroMoney(refund) ? (
              <Amount term={t('returns.refund')} value={money(refund)} />
            ) : null}
          </dl>

          {!isZeroMoney(refund) ? (
            <div className="space-y-2">
              <label className="block space-y-1">
                <span className="block text-control">{t('returns.refundBy')}</span>
                <Select
                  value={method}
                  onChange={(event) => {
                    const next = MONEY_METHODS.find((one) => one === event.target.value);
                    if (next) {
                      setMethod(next);
                    }
                  }}
                >
                  {MONEY_METHODS.map((one) => (
                    <option key={one} value={one}>
                      {t(`pos.methods.${one}`)}
                    </option>
                  ))}
                </Select>
              </label>
              {method === 'CASH' ? (
                <p className="text-xs text-muted-foreground">{t('returns.cashFromDrawer')}</p>
              ) : (
                <Field
                  label={t('returns.reference')}
                  value={reference}
                  maxLength={60}
                  onChange={(event) => setReference(event.target.value)}
                />
              )}
            </div>
          ) : null}
        </Card>

        {late ? (
          <Card className="space-y-3 border-l-2 border-l-warning p-4">
            <div>
              <h2 className="text-sm font-semibold">{t('returns.lateTitle')}</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                {t('returns.lateBody', { days: sale.age.days })}
              </p>
            </div>
            <label className="block space-y-1">
              <span className="block text-control">{t('returns.reason')}</span>
              <Textarea
                value={reason}
                maxLength={500}
                placeholder={t('returns.reasonPlaceholder')}
                onChange={(event) => setReason(event.target.value)}
                className="min-h-16"
              />
            </label>
            {needsManager ? (
              <RemoteApproval
                send={() =>
                  browserApi.POST('/api/v1/approval-requests/return', { body: body(null) })
                }
                onApproved={(requestId, name) => setRemote({ requestId, name })}
              />
            ) : null}
            {needsManager && !remote ? (
              <p className="text-xs font-medium text-muted-foreground">{t('pos.orPin')}</p>
            ) : null}
            {needsManager && !remote ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                <Field
                  label={t('salesList.managerUsername')}
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                />
                <Field
                  label={t('salesList.managerPin')}
                  type="password"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={6}
                  value={pin}
                  onChange={(event) => setPin(toLatinDigits(event.target.value).replace(/\D/g, ''))}
                  className="tracking-widest"
                />
              </div>
            ) : null}
          </Card>
        ) : (
          <Card className="space-y-1 p-4">
            <label className="block space-y-1">
              <span className="block text-control">{t('returns.reason')}</span>
              <Textarea
                value={reason}
                maxLength={500}
                onChange={(event) => setReason(event.target.value)}
                className="min-h-14"
              />
            </label>
          </Card>
        )}

        {failure ? <FormError>{failure}</FormError> : null}
        <Button
          type="submit"
          variant="primary"
          className="w-full"
          disabled={pending || chosen.length === 0 || anyBad}
        >
          {pending ? t('returns.submitting') : t('returns.submit')}
        </Button>
      </div>
    </form>
  );
}

function Amount({ term, value }: { term: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted-foreground">{term}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}
