'use client';

import type { ApprovalRequest } from '@bag-erp/shared';
import { ShieldCheck } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Popover } from 'radix-ui';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { FormError } from '@/components/ui/form-error';
import { StatusBadge } from '@/components/ui/status-badge';
import { explain } from '@/features/purchasing/explain';
import { chime } from '@/features/transfers/transfer-notices';
import { browserApi } from '@/lib/browser-api';
import { formatMoney, formatNumber } from '@/lib/format';

/** How often the admin's screen looks for new requests. */
const POLL_MS = 4000;
const SHOWN_LINES = 4;

/**
 * Requests from the counters, waiting for this person: a count in the top
 * bar, a chime when a new one comes, and the list with Approve and Decline.
 * What each request asks was worked out by the server from the real cart.
 */
export function ApprovalNotices() {
  const t = useTranslations();
  const [items, setItems] = useState<ApprovalRequest[]>([]);
  const [open, setOpen] = useState(false);
  const seen = useRef<Set<string> | null>(null);

  const load = useCallback(async () => {
    const { data } = await browserApi.GET('/api/v1/approval-requests/pending');
    if (!data) {
      return;
    }
    const known = seen.current;
    const fresh = known !== null && data.items.some((item) => !known.has(item.id));
    seen.current = new Set(data.items.map((item) => item.id));
    setItems(data.items);
    if (fresh) {
      chime();
      setOpen(true);
    }
  }, []);

  useEffect(() => {
    const first = window.setTimeout(() => void load(), 0);
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void load();
      }
    }, POLL_MS);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, [load]);

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        aria-label={t('approvals.title')}
        title={t('approvals.title')}
        className="relative inline-flex size-11 items-center justify-center rounded-md text-topbar-foreground md:size-9 transition-colors duration-150 ease-standard hover:bg-topbar-hover"
      >
        <ShieldCheck className="size-4" aria-hidden />
        {items.length > 0 ? (
          <span className="absolute -top-0.5 -right-0.5 min-w-4 rounded-full bg-danger px-1 text-center text-2xs leading-4 font-semibold text-white tabular-nums">
            {items.length}
          </span>
        ) : null}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={8}
          className="z-50 w-96 max-w-screen rounded-lg border border-border bg-surface text-foreground shadow-overlay data-[state=open]:animate-overlay-in"
        >
          <h2 className="border-b border-border px-4 py-3 text-sm font-semibold">
            {t('approvals.title')}
          </h2>
          {items.length === 0 ? (
            <p className="px-4 py-6 text-center text-muted-foreground">{t('approvals.empty')}</p>
          ) : (
            <ul className="scroll-quiet max-h-96 divide-y divide-border overflow-y-auto">
              {items.map((item) => (
                <RequestItem key={item.id} item={item} onDecided={() => void load()} />
              ))}
            </ul>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function RequestItem({ item, onDecided }: { item: ApprovalRequest; onDecided: () => void }) {
  const t = useTranslations();
  const locale = useLocale();
  const money = (value: string | null) => (value ? formatMoney(value, locale) : '—');
  const [busy, setBusy] = useState<'approve' | 'decline' | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const { summary } = item;

  async function decide(approve: boolean) {
    setBusy(approve ? 'approve' : 'decline');
    setFailure(null);
    const { data, error } = await browserApi.POST('/api/v1/approval-requests/{id}/decide', {
      params: { path: { id: item.id } },
      body: { approve, note: null },
    });
    setBusy(null);
    if (data) {
      onDecided();
    } else {
      setFailure(explain(t, error));
    }
  }

  return (
    <li className="space-y-2 px-4 py-3">
      <p className="font-medium">
        {t('approvals.from', {
          name: item.requestedBy?.fullName ?? '—',
          store: item.location.name,
        })}
      </p>
      <div className="flex flex-wrap gap-1">
        {summary.needs.map((need) => (
          <StatusBadge key={need} tone="warning">
            {t(`approvals.needs.${need}`)}
          </StatusBadge>
        ))}
      </div>
      <ul className="text-muted-foreground">
        {summary.lines.slice(0, SHOWN_LINES).map((line, index) => (
          <li key={index} className="flex justify-between gap-3">
            <span className="truncate">{line.name}</span>
            <span className="shrink-0 tabular-nums">
              {formatNumber(line.quantity, locale)}
              {line.unitPrice ? ` × ${money(line.unitPrice)}` : ''}
            </span>
          </li>
        ))}
        {summary.lines.length > SHOWN_LINES ? (
          <li>{t('approvals.moreLines', { count: summary.lines.length - SHOWN_LINES })}</li>
        ) : null}
      </ul>
      {item.kind === 'SALE' ? (
        <dl className="space-y-0.5 tabular-nums">
          {summary.needs.includes('DISCOUNT') || summary.needs.includes('BELOW_FLOOR') ? (
            <Row term={t('approvals.discount')} value={`−${money(summary.discount)}`} />
          ) : null}
          <Row term={t('approvals.total')} value={money(summary.total)} strong />
          {summary.needs.includes('CREDIT_OVER_LIMIT') ? (
            <>
              <Row term={t('approvals.onCredit')} value={money(summary.credit)} />
              <Row term={t('approvals.owesNow')} value={money(summary.owed)} />
              <Row term={t('approvals.creditLimit')} value={money(summary.creditLimit)} />
            </>
          ) : null}
          {summary.customer ? (
            <Row term={t('approvals.customer')} value={summary.customer.name} />
          ) : null}
        </dl>
      ) : (
        <p className="text-muted-foreground">
          {t('approvals.returnOf', {
            number: summary.saleNumber ?? '—',
            days: summary.saleAgeDays ?? 0,
          })}
          {summary.reason ? <span className="block">“{summary.reason}”</span> : null}
        </p>
      )}
      {failure ? <FormError>{failure}</FormError> : null}
      <div className="flex justify-end gap-2 pt-1">
        <Button onClick={() => void decide(false)} disabled={busy !== null} className="min-w-24">
          {busy === 'decline' ? t('approvals.declining') : t('approvals.decline')}
        </Button>
        <Button
          variant="primary"
          onClick={() => void decide(true)}
          disabled={busy !== null}
          className="min-w-24"
        >
          {busy === 'approve' ? t('approvals.approving') : t('approvals.approve')}
        </Button>
      </div>
    </li>
  );
}

function Row({ term, value, strong = false }: { term: string; value: string; strong?: boolean }) {
  return (
    <div className={strong ? 'flex justify-between font-semibold' : 'flex justify-between'}>
      <dt className={strong ? undefined : 'text-muted-foreground'}>{term}</dt>
      <dd>{value}</dd>
    </div>
  );
}
