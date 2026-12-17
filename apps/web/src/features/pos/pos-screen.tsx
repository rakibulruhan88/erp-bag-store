'use client';

import {
  apiErrorSchema,
  isZeroMoney,
  overCreditLimit,
  type PosContext,
  type PriceList,
  type Sale,
  type SaleApproval,
  type Shift,
  type VariantSearchHit,
} from '@bag-erp/shared';
import { ArrowLeft, CheckCircle2, Clock, Pause, Printer, Tags } from 'lucide-react';
import Link from 'next/link';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ConfirmButton } from '@/components/ui/confirm-button';
import { FormError } from '@/components/ui/form-error';
import { VariantSearchBox } from '@/features/catalog/variant-search-box';
import { explain } from '@/features/purchasing/explain';
import { errorKeyOf } from '@/lib/api-error';
import { browserApi } from '@/lib/browser-api';
import { formatMoney, formatNumber } from '@/lib/format';
import { useStoredState } from '@/lib/use-stored-state';
import {
  addToCart,
  isTypedPrice,
  lineFromHit,
  listPriceOf,
  moneyOf,
  NEEDS_APPROVAL,
  setQuantity,
  settle,
  totalsOf,
  type CartLine,
  type PaymentLine,
} from './cart';
import { ApprovalDialog } from './approval-dialog';
import { CartTable } from './cart-table';
import { CheckoutPanel } from './checkout-panel';
import { belongsToSearch, focusPlace } from './scan-focus';
import type { CounterCustomer } from './customer-picker';
import {
  cartKey,
  EMPTY_CART,
  heldKey,
  hold,
  MAX_HELD,
  NO_HELD,
  parseCart,
  parseHeld,
  type OpenCart,
} from './held-sales';
import { OpenShift } from './open-shift';
import { OtherStoresDialog } from './other-stores-dialog';
import { ReceiptPrint } from './receipt';
import { ShiftMenu } from './shift-menu';
import { LocationDot } from '@/components/location-dot';

const cashOnly = (): PaymentLine[] => [
  { key: crypto.randomUUID(), method: 'CASH', amount: '', reference: '' },
];

/**
 * The counter: scan, adjust, take payment, print. Keyboard first: F2 jumps to
 * the search box, F4 to the bill discount, Ctrl+Enter completes the sale, and
 * after a sale Enter starts the next one. Nothing animates in the way of a
 * scan.
 */
export function PosScreen({
  initial,
  userId,
  userName,
  slipNumber,
}: {
  initial: PosContext;
  userId: string;
  userName: string;
  /** An exchange slip to offer, when opened from a return. */
  slipNumber?: string;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const format = useFormatter();
  const [context, setContext] = useState(initial);
  const [closed, setClosed] = useState<Shift | null>(null);
  const [payments, setPayments] = useState<PaymentLine[]>(cashOnly);
  const [tendered, setTendered] = useState('');
  const [saleKey, setSaleKey] = useState(() => crypto.randomUUID());
  const [available, setAvailable] = useState<Record<string, number>>({});
  const [flash, setFlash] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState<Sale | null>(null);
  const [approval, setApproval] = useState<SaleApproval | null>(null);
  /** Who approved: typed at the counter, or answered from elsewhere. */
  const [approverName, setApproverName] = useState<string | null>(null);
  const [askingApproval, setAskingApproval] = useState(false);
  const [otherStoresFor, setOtherStoresFor] = useState<string | null>(null);
  /** The sale just completed, shown until the next one starts; the stored cart is already empty. */
  const [soldCart, setSoldCart] = useState<OpenCart | null>(null);
  const [autoPrint, setAutoPrint] = useStoredState('pos-auto-print', false, (raw) =>
    typeof raw === 'boolean' ? raw : null,
  );
  const searchRef = useRef<HTMLInputElement>(null);
  const discountRef = useRef<HTMLInputElement>(null);
  const newSaleRef = useRef<HTMLButtonElement>(null);
  const flashTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const shift = context.shift;
  const storeId = shift?.location.id ?? context.store?.id ?? null;
  const [held, setHeld] = useStoredState(heldKey(userId, storeId ?? 'none'), NO_HELD, parseHeld);
  // The open sale lives in this browser's storage, so a reload, a crash or a
  // click on Admin loses nothing; it is emptied when the sale completes.
  const storedCartKey = cartKey(userId, storeId ?? 'none');
  const [storedCart, storeCart] = useStoredState(storedCartKey, EMPTY_CART, parseCart);
  const updateCart = useCallback(
    (change: (current: OpenCart) => OpenCart) => {
      let current = EMPTY_CART;
      try {
        current =
          parseCart(JSON.parse(window.localStorage.getItem(storedCartKey) ?? 'null')) ?? EMPTY_CART;
      } catch {
        current = EMPTY_CART;
      }
      storeCart(change(current));
    },
    [storedCartKey, storeCart],
  );
  const { lines, billDiscount, customer } = done && soldCart ? soldCart : storedCart;
  const setLines = useCallback(
    (next: CartLine[] | ((current: CartLine[]) => CartLine[])) =>
      updateCart((cart) => ({
        ...cart,
        lines: typeof next === 'function' ? next(cart.lines) : next,
      })),
    [updateCart],
  );
  const setBillDiscount = useCallback(
    (value: string) => updateCart((cart) => ({ ...cart, billDiscount: value })),
    [updateCart],
  );
  const setCustomer = useCallback(
    (value: CounterCustomer | null) => updateCart((cart) => ({ ...cart, customer: value })),
    [updateCart],
  );
  // A wholesale customer buys at wholesale prices, as the API will price it.
  const priceList: PriceList = customer?.kind === 'WHOLESALE' ? 'WHOLESALE' : 'RETAIL';
  const totals = useMemo(
    () => totalsOf(lines, billDiscount, context.discount, context.promotions, priceList),
    [lines, billDiscount, context.discount, context.promotions, priceList],
  );
  const settled = totals.sale ? settle(totals.sale.total, payments, tendered) : null;
  const discountNeedsApproval = NEEDS_APPROVAL.includes(totals.problem);
  // Credit past the customer's limit needs a manager, unless this seller may.
  const creditIndex = payments.findIndex((payment) => payment.method === 'CREDIT');
  const creditPart = creditIndex >= 0 ? (settled?.amounts[creditIndex] ?? null) : null;
  const creditOver =
    customer?.creditLimit &&
    creditPart &&
    !context.customers.overLimit &&
    overCreditLimit(customer.balance, creditPart, customer.creditLimit)
      ? customer.creditLimit
      : null;
  const shortLine = lines.find(
    (line) =>
      available[line.variantId] !== undefined && line.quantity > (available[line.variantId] ?? 0),
  );
  const creditWithoutCustomer =
    customer === null && payments.some((payment) => payment.method === 'CREDIT');
  const canComplete =
    lines.length > 0 &&
    shortLine === undefined &&
    !creditWithoutCustomer &&
    (totals.problem === null || (discountNeedsApproval && approval !== null)) &&
    (creditOver === null || approval !== null) &&
    settled !== null &&
    settled.problem === null;

  const reload = useCallback(async (locationId?: string) => {
    const { data } = await browserApi.GET('/api/v1/pos/context', {
      params: { query: locationId ? { locationId } : {} },
    });
    if (data) {
      setContext(data);
    }
  }, []);

  // Stock at this store for what is in the cart.
  const variantIds = lines.map((line) => line.variantId).join(',');
  useEffect(() => {
    if (!storeId || !variantIds) {
      return;
    }
    let current = true;
    browserApi
      .GET('/api/v1/inventory/quantities', {
        params: { query: { locationId: storeId, variantIds } },
      })
      .then(({ data }) => {
        if (current && data) {
          setAvailable(data.quantities);
        }
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [storeId, variantIds]);

  useEffect(() => () => clearTimeout(flashTimer.current), []);

  function add(hit: VariantSearchHit) {
    if (done) {
      // A scan after a finished sale starts the next sale with that item.
      startNewSale();
    }
    setLines((current) => addToCart(current, hit));
    setFailure(null);
    setFlash(hit.id);
    clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setFlash(null), 700);
  }

  const startNewSale = useCallback(() => {
    updateCart(() => EMPTY_CART);
    setSoldCart(null);
    setPayments(cashOnly());
    setTendered('');
    setSaleKey(crypto.randomUUID());
    setFailure(null);
    setNotice(null);
    setDone(null);
    setApproval(null);
    requestAnimationFrame(() => searchRef.current?.focus());
  }, [updateCart]);

  function holdSale() {
    const next = hold(held, lines, billDiscount, customer);
    if (!next) {
      setNotice(t('pos.heldFull', { count: MAX_HELD }));
      return;
    }
    setHeld(next);
    startNewSale();
    setNotice(t('pos.heldNotice'));
  }

  function resume(id: string) {
    const sale = held.find((entry) => entry.id === id);
    if (!sale || lines.length > 0) {
      return;
    }
    setHeld(held.filter((entry) => entry.id !== id));
    updateCart(() => ({
      lines: sale.lines,
      billDiscount: sale.billDiscount,
      customer: sale.customer ?? null,
    }));
    setNotice(null);
    requestAnimationFrame(() => searchRef.current?.focus());
  }

  /** A price changed while the cart was open: read every product's price again. */
  async function refreshPrices() {
    const productIds = [...new Set(lines.map((line) => line.productId))];
    const prices = new Map<
      string,
      { retailPrice: string; wholesalePrice: string | null; tiers: CartLine['tiers'] }
    >();
    await Promise.all(
      productIds.map(async (id) => {
        const { data } = await browserApi.GET('/api/v1/catalog/products/{id}', {
          params: { path: { id } },
        });
        for (const variant of data?.variants ?? []) {
          prices.set(variant.id, variant);
        }
      }),
    );
    setLines((current) =>
      current.map((line) => {
        const fresh = prices.get(line.variantId);
        return fresh
          ? {
              ...line,
              unitPrice: fresh.retailPrice,
              wholesalePrice: fresh.wholesalePrice,
              tiers: fresh.tiers,
            }
          : line;
      }),
    );
    setNotice(t('pos.pricesChanged'));
  }

  /** The sale as the API takes it: to complete it, or to ask a manager elsewhere about it. */
  const saleBody = useCallback(
    (given: SaleApproval | null) => {
      if (!totals.sale || !settled || !storeId) {
        return null;
      }
      // A payment line left at nothing (say, cash when the card paid it all)
      // is not a payment: it is left out rather than refused by the server.
      const paid = payments
        .map((payment, index) => ({
          method: payment.method,
          amount: settled.amounts[index] ?? '0',
          reference: payment.reference.trim() || null,
          returnId: payment.slip?.id ?? null,
        }))
        .filter((payment) => !isZeroMoney(payment.amount));
      // The box, or what was typed in the cash line beyond the bill.
      const cashTendered = paid.some((payment) => payment.method === 'CASH')
        ? settled.tendered
        : null;
      return {
        idempotencyKey: saleKey,
        locationId: storeId,
        lines: lines.map((line, index) => ({
          variantId: line.variantId,
          quantity: line.quantity,
          discount: moneyOf(line.discount) ?? '0',
          unitPrice: isTypedPrice(line, priceList) ? (totals.prices[index] ?? null) : null,
        })),
        billDiscount: moneyOf(billDiscount) ?? '0',
        customerId: customer?.id ?? null,
        payments: paid,
        cashTendered,
        expectedTotal: totals.sale.total,
        note: null,
        approval: given,
      };
    },
    [totals, settled, storeId, payments, saleKey, lines, billDiscount, customer, priceList],
  );

  const complete = useCallback(async () => {
    if (!canComplete || !totals.sale || !settled || !storeId || pending) {
      return;
    }
    setPending(true);
    setFailure(null);
    setNotice(null);
    const body = saleBody(discountNeedsApproval || creditOver !== null ? approval : null);
    if (!body) {
      setPending(false);
      return;
    }
    try {
      const { data, error } = await browserApi.POST('/api/v1/sales', { body });
      const reason = data ? null : errorKeyOf(error);
      if (data) {
        // Shown as sold, while the stored cart is emptied so nothing can be sold twice.
        setSoldCart({ lines, billDiscount, customer });
        updateCart(() => EMPTY_CART);
        setDone(data);
        void reload();
      } else if (reason === 'PRICE_CHANGED') {
        await refreshPrices();
      } else {
        if (
          reason === 'APPROVAL_INVALID' ||
          reason === 'APPROVAL_LOCKED' ||
          reason === 'APPROVER_LIMIT' ||
          reason === 'CANNOT_DECIDE_OWN' ||
          reason?.startsWith('APPROVAL_REQUEST_')
        ) {
          setApproval(null);
        }
        const parsed = apiErrorSchema.safeParse(error);
        const details = parsed.success ? (parsed.data.details ?? []) : [];
        setFailure(
          reason === 'CREDIT_LIMIT_EXCEEDED' && details.length === 2
            ? t('pos.creditLimitHit', {
                limit: formatMoney(details[0] ?? '0', locale),
                owed: formatMoney(details[1] ?? '0', locale),
              })
            : explain(t, error),
        );
      }
    } catch {
      // Sent again with the same key, a sale that did go through is not made twice.
      setFailure(t('errors.UNEXPECTED'));
    }
    setPending(false);
    // refreshPrices reads the lines it is given; the rest is stable per render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    canComplete,
    totals,
    settled,
    storeId,
    pending,
    tendered,
    saleKey,
    lines,
    billDiscount,
    payments,
    approval,
    saleBody,
    discountNeedsApproval,
    customer,
    updateCart,
    reload,
    t,
  ]);

  // Print the receipt as soon as the sale is done, when asked to.
  useEffect(() => {
    if (done && autoPrint) {
      const timer = setTimeout(() => window.print(), 50);
      return () => clearTimeout(timer);
    }
    if (done) {
      newSaleRef.current?.focus();
    }
  }, [done, autoPrint]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'F2') {
        event.preventDefault();
        searchRef.current?.focus();
      } else if (event.key === 'F4') {
        event.preventDefault();
        discountRef.current?.focus();
      } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        void complete();
      } else if (belongsToSearch(event, focusPlace(event.target, document))) {
        // A scan while a button has focus: the code goes to the search box.
        searchRef.current?.focus();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [complete]);

  const money = (value: string) => formatMoney(value, locale);

  return (
    <div className="flex h-dvh flex-col bg-background">
      <header className="flex shrink-0 items-center gap-1 bg-topbar px-2 pt-[env(safe-area-inset-top)] text-topbar-foreground *:shrink-0 max-md:h-14 md:h-13 md:gap-2">
        <Link
          href="/"
          className="flex h-11 items-center gap-1.5 rounded-md px-2 font-medium transition-colors duration-150 ease-standard hover:bg-topbar-hover"
        >
          <ArrowLeft className="size-4" aria-hidden />
          {t('pos.admin')}
        </Link>
        <span className="mx-1 h-5 w-px bg-topbar-foreground/20" aria-hidden />
        <span className="inline-flex items-center gap-2 font-semibold">
          {storeId ? <LocationDot locationId={storeId} /> : null}
          {shift?.location.name ?? context.store?.name ?? ''}
        </span>
        {shift ? (
          <ShiftMenu
            shift={shift}
            cartCount={done ? 0 : lines.length}
            onChanged={(next) => setContext((current) => ({ ...current, shift: next }))}
            onClosed={(next) => {
              setClosed(next);
              startNewSale();
              void reload(next.location.id);
            }}
          />
        ) : null}
        <span className="flex-1" />
        <span className="hidden text-topbar-foreground/80 sm:inline">{userName}</span>
      </header>

      {!shift ? (
        <OpenShift
          context={context}
          closed={closed}
          onOpened={(id) => {
            setClosed(null);
            void reload(id);
            requestAnimationFrame(() => searchRef.current?.focus());
          }}
        />
      ) : (
        <main className="flex min-h-0 flex-1 flex-col max-lg:overflow-y-auto lg:grid lg:grid-cols-pos">
          <section className="flex flex-col gap-3 p-4 max-lg:shrink-0 lg:min-h-0">
            <div className="flex flex-wrap items-start gap-2">
              <div className="min-w-60 flex-1">
                <VariantSearchBox
                  onPick={add}
                  placeholder={t('pos.search')}
                  priceOf={(hit) => money(listPriceOf(lineFromHit(hit), priceList))}
                  size="lg"
                  floating
                  inputRef={searchRef}
                  autoFocus
                />
              </div>
              {lines.length > 0 && !done ? (
                <Button className="h-12" onClick={holdSale}>
                  <Pause aria-hidden />
                  {t('pos.hold')}
                </Button>
              ) : null}
              {held.length > 0 ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button className="h-12">
                      <Clock aria-hidden />
                      {t('pos.heldCount', { count: formatNumber(held.length, locale) })}
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent className="w-72">
                    <DropdownMenuLabel>
                      {lines.length > 0 ? t('pos.resumeHint') : t('pos.held')}
                    </DropdownMenuLabel>
                    {held.map((entry) => {
                      const list: PriceList =
                        entry.customer?.kind === 'WHOLESALE' ? 'WHOLESALE' : 'RETAIL';
                      const total = entry.lines.reduce(
                        (sum, line) => sum + Number(listPriceOf(line, list)) * line.quantity,
                        0,
                      );
                      return (
                        <DropdownMenuItem
                          key={entry.id}
                          disabled={lines.length > 0}
                          onSelect={() => resume(entry.id)}
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block truncate">{entry.lines[0]?.name}</span>
                            <span className="block text-xs text-muted-foreground tabular-nums">
                              {t('pos.heldItem', {
                                count: entry.lines.reduce((sum, line) => sum + line.quantity, 0),
                                total: money(total.toFixed(2)),
                              })}
                            </span>
                          </span>
                          <span className="text-xs text-muted-foreground tabular-nums">
                            {format.dateTime(new Date(entry.heldAt), { timeStyle: 'short' })}
                          </span>
                        </DropdownMenuItem>
                      );
                    })}
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null}
              {lines.length > 0 && !done ? (
                <ConfirmButton
                  label={t('pos.clear')}
                  title={t('pos.clearTitle')}
                  description={t('pos.clearBody')}
                  confirmLabel={t('pos.clear')}
                  onConfirm={async () => {
                    startNewSale();
                  }}
                  className="h-12"
                />
              ) : null}
            </div>
            {notice ? (
              <p role="status" className="rounded-md bg-warning-subtle px-3 py-2 text-warning">
                {notice}
              </p>
            ) : null}
            {failure ? <FormError>{failure}</FormError> : null}
            {priceList === 'WHOLESALE' && lines.length > 0 ? (
              <p
                role="status"
                className="flex items-center gap-2 rounded-md bg-info-subtle px-3 py-2 text-info"
              >
                <Tags className="size-4 shrink-0" aria-hidden />
                {context.priceOverride && !done
                  ? t('pos.wholesaleOnTyped', { name: customer?.name ?? '' })
                  : t('pos.wholesaleOn', { name: customer?.name ?? '' })}
              </p>
            ) : null}
            <Card className="overflow-hidden lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
              <CartTable
                lines={lines}
                lineTotals={totals.sale?.lineTotals ?? []}
                prices={totals.prices}
                priceList={priceList}
                canTypePrice={context.priceOverride && priceList === 'WHOLESALE'}
                onPrice={(id, typedPrice) =>
                  setLines((current) =>
                    current.map((line) => (line.variantId === id ? { ...line, typedPrice } : line)),
                  )
                }
                promotions={totals.promotions}
                below={totals.below}
                available={available}
                flash={flash}
                canDiscount={context.discount.allowed}
                locked={done !== null}
                onOtherStores={setOtherStoresFor}
                onQuantity={(id, quantity) =>
                  setLines((current) => setQuantity(current, id, quantity))
                }
                onDiscount={(id, discount) =>
                  setLines((current) =>
                    current.map((line) => (line.variantId === id ? { ...line, discount } : line)),
                  )
                }
                onRemove={(id) =>
                  setLines((current) => current.filter((line) => line.variantId !== id))
                }
              />
            </Card>
          </section>

          {/* On a narrow screen the panel's parts join the page, so the total and
              the button that completes the sale can stay at its foot. */}
          <aside className="contents border-border bg-surface lg:flex lg:min-h-0 lg:flex-col lg:border-l">
            {done ? (
              <div className="flex flex-1 animate-fade-in flex-col justify-center gap-6 border-t border-border bg-surface p-6 lg:border-t-0">
                <div className="space-y-1">
                  <CheckCircle2 className="size-8 text-success" aria-hidden />
                  <p className="text-lg font-semibold">{t('pos.done')}</p>
                  <p lang="en" className="text-muted-foreground tabular-nums">
                    {done.number}
                  </p>
                </div>
                {Number(done.change) > 0 ? (
                  <div className="rounded-lg bg-success-subtle p-5">
                    <p className="text-control text-success">{t('pos.giveChange')}</p>
                    <p className="mt-1 text-4xl font-semibold tracking-tight text-success tabular-nums">
                      {money(done.change)}
                    </p>
                    <p className="mt-2 text-muted-foreground tabular-nums">
                      {t('pos.total')} {money(done.total)}
                    </p>
                  </div>
                ) : (
                  <div className="rounded-lg bg-surface-muted p-5">
                    <p className="text-control text-muted-foreground">{t('pos.noChange')}</p>
                    <p className="mt-1 text-4xl font-semibold tracking-tight tabular-nums">
                      {money(done.total)}
                    </p>
                  </div>
                )}
                <CreditNote sale={done} money={money} />
                <div className="space-y-2">
                  <Button
                    ref={newSaleRef}
                    variant="primary"
                    className="h-12 w-full text-base"
                    onClick={startNewSale}
                  >
                    {t('pos.newSale')}
                  </Button>
                  <Button className="h-10 w-full" onClick={() => window.print()}>
                    <Printer aria-hidden />
                    {t('pos.printReceipt')}
                  </Button>
                  <label className="flex items-center gap-2 pt-1 text-control text-muted-foreground">
                    <input
                      type="checkbox"
                      checked={autoPrint}
                      onChange={(event) => setAutoPrint(event.target.checked)}
                      className="size-4 accent-(--accent)"
                    />
                    {t('pos.autoPrint')}
                  </label>
                </div>
                <ReceiptPrint
                  sale={done}
                  business={context.business}
                  footer={context.receiptFooter}
                />
              </div>
            ) : (
              <CheckoutPanel
                totals={totals}
                limit={context.discount}
                billDiscount={billDiscount}
                onBillDiscount={setBillDiscount}
                discountRef={discountRef}
                payments={payments}
                onPayments={setPayments}
                tendered={tendered}
                onTendered={setTendered}
                settled={settled}
                canComplete={canComplete}
                pending={pending}
                onComplete={() => void complete()}
                lineNames={lines.map((line) => line.name)}
                stockProblem={
                  shortLine
                    ? t('pos.shortProblem', {
                        name: shortLine.name,
                        count: formatNumber(available[shortLine.variantId] ?? 0, locale),
                      })
                    : null
                }
                approvedBy={approval ? approverName : null}
                onAskApproval={() => setAskingApproval(true)}
                onClearApproval={() => setApproval(null)}
                customer={customer}
                onCustomer={setCustomer}
                customerAccess={context.customers}
                slipNumber={slipNumber}
                creditOver={creditOver}
              />
            )}
          </aside>
        </main>
      )}
      {askingApproval ? (
        <ApprovalDialog
          reason={
            totals.problem === 'BELOW_MIN_PRICE'
              ? 'floor'
              : discountNeedsApproval
                ? 'discount'
                : 'credit'
          }
          send={() => {
            const body = saleBody(null);
            return body
              ? browserApi.POST('/api/v1/approval-requests/sale', { body })
              : Promise.resolve({ error: undefined });
          }}
          onDone={(given, name) => {
            setAskingApproval(false);
            if (given) {
              setApproval(given);
              setApproverName(name);
            }
          }}
        />
      ) : null}
      {otherStoresFor && storeId ? (
        <OtherStoresFor
          lines={lines}
          variantId={otherStoresFor}
          available={available}
          storeId={storeId}
          onClose={() => setOtherStoresFor(null)}
        />
      ) : null}
    </div>
  );
}

/** After a sale left partly on credit: to whom, and how much. */
function CreditNote({ sale, money }: { sale: Sale; money: (value: string) => string }) {
  const t = useTranslations('pos');
  const credit = sale.payments.find((payment) => payment.method === 'CREDIT');
  if (!credit || !sale.customer) {
    return null;
  }
  return (
    <div className="flex items-baseline justify-between gap-3 rounded-md bg-warning-subtle px-4 py-3 text-warning">
      <span>{t('creditTo', { name: sale.customer.name })}</span>
      <span className="font-semibold tabular-nums">{money(credit.amount)}</span>
    </div>
  );
}

/** The other-stores dialog for one cart line, asking for what this store lacks. */
function OtherStoresFor({
  lines,
  variantId,
  available,
  storeId,
  onClose,
}: {
  lines: CartLine[];
  variantId: string;
  available: Record<string, number>;
  storeId: string;
  onClose: () => void;
}) {
  const line = lines.find((entry) => entry.variantId === variantId);
  if (!line) {
    return null;
  }
  const short = Math.max(1, line.quantity - (available[variantId] ?? 0));
  return <OtherStoresDialog line={line} storeId={storeId} short={short} onClose={onClose} />;
}
