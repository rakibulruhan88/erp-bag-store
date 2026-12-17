'use client';

import { transferEventSchema, type TransferEvent } from '@bag-erp/shared';
import { Bell, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { browserApi } from '@/lib/browser-api';
import { cn } from '@/lib/cn';
import { formatNumber } from '@/lib/format';

const EVENTS_URL = '/api/v1/stock-transfers/events';
/** Fired on this page after the user changes a transfer, so the bell counts again. */
const CHANGED_EVENT = 'transfer-changed';

/** Tells the bell that this user just acted on a transfer (no notice comes for one's own change). */
export function announceTransferChange(): void {
  window.dispatchEvent(new Event(CHANGED_EVENT));
}
/** A notice that needs no action fades after this; an instant request stays. */
const NOTICE_MS = 10_000;
const MAX_NOTICES = 3;

interface Notice {
  key: string;
  event: TransferEvent;
  /** Playing its exit; removed when that ends. */
  leaving: boolean;
}

/** How long the exit plays; matches `--animate-leave`. */
const LEAVE_MS = 150;

/** Two soft tones, so a store hears that the shop next door is asking. */
export function chime(): void {
  try {
    const audio = new AudioContext();
    [660, 880].forEach((frequency, index) => {
      const tone = audio.createOscillator();
      const gain = audio.createGain();
      const start = audio.currentTime + index * 0.16;
      tone.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.12, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.28);
      tone.connect(gain).connect(audio.destination);
      tone.start(start);
      tone.stop(start + 0.3);
    });
    window.setTimeout(() => void audio.close(), 800);
  } catch {
    // No sound where the browser does not allow it; the notice still shows.
  }
}

/**
 * The bell in the top bar: how many transfers wait on this user, and a notice
 * the moment one changes. Notices come over a server-sent event stream; the
 * count is read again from the API, so a missed notice costs nothing.
 */
export function TransferNotices() {
  const t = useTranslations('transfers');
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const [count, setCount] = useState(0);
  const [notices, setNotices] = useState<Notice[]>([]);
  /** Bumped whenever the count may have changed, to read it again. */
  const [stale, setStale] = useState(0);
  const onTransfers = useRef(false);

  useEffect(() => {
    onTransfers.current = pathname.startsWith('/transfers');
  }, [pathname]);

  useEffect(() => {
    let current = true;
    browserApi
      .GET('/api/v1/stock-transfers/action-count')
      .then(({ data }) => {
        if (current && data) {
          setCount(data.count);
        }
      })
      // Offline for a moment; the next notice or page change tries again.
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [pathname, stale]);

  /** Plays a notice's exit, then removes it. */
  const leave = useCallback((key: string) => {
    setNotices((list) => list.map((had) => (had.key === key ? { ...had, leaving: true } : had)));
    window.setTimeout(() => setNotices((list) => list.filter((had) => had.key !== key)), LEAVE_MS);
  }, []);

  useEffect(() => {
    const source = new EventSource(EVENTS_URL);
    const recount = () => setStale((value) => value + 1);
    source.addEventListener('ready', recount);
    window.addEventListener(CHANGED_EVENT, recount);
    source.addEventListener('transfer', (message: MessageEvent<unknown>) => {
      if (typeof message.data !== 'string') {
        return;
      }
      const parsed = transferEventSchema.safeParse(JSON.parse(message.data));
      if (!parsed.success) {
        return;
      }
      const event = parsed.data;
      const key = `${event.transferId}:${event.status}:${event.discrepancy}`;
      setNotices((list) =>
        [{ key, event, leaving: false }, ...list.filter((had) => had.key !== key)].slice(
          0,
          MAX_NOTICES,
        ),
      );
      if (event.kind === 'INSTANT' && event.status === 'REQUESTED') {
        chime();
      } else {
        window.setTimeout(() => leave(key), NOTICE_MS);
      }
      recount();
      if (onTransfers.current) {
        router.refresh();
      }
    });
    return () => {
      source.close();
      window.removeEventListener(CHANGED_EVENT, recount);
    };
  }, [leave, router]);

  const sentence = (event: TransferEvent) => {
    const item = t('noticeItem', {
      name: event.firstItem,
      count: formatNumber(event.units, locale),
    });
    const values = { from: event.from.name, to: event.to.name, item, number: event.number };
    if (event.status === 'RECEIVED') {
      return event.discrepancy === 'OPEN' ? t('noticeShort', values) : t('noticeRECEIVED', values);
    }
    return t(`notice${event.status}`, values);
  };

  return (
    <>
      <Link
        href="/transfers?view=action"
        aria-label={t('notifications')}
        title={t('notifications')}
        className="relative inline-flex size-11 items-center justify-center rounded-md text-topbar-foreground md:size-9 transition-colors duration-150 ease-standard hover:bg-topbar-hover"
      >
        <Bell className="size-4" aria-hidden />
        {count > 0 ? (
          <span className="absolute -top-0.5 -right-0.5 min-w-4 rounded-full bg-danger px-1 text-center text-2xs leading-4 font-semibold text-white tabular-nums">
            {formatNumber(count, locale)}
          </span>
        ) : null}
      </Link>
      <div
        aria-live="polite"
        className="pointer-events-none above-tabs fixed right-4 z-50 flex w-[min(22rem,calc(100vw-2rem))] flex-col gap-2"
      >
        {notices.map(({ key, event, leaving }) => (
          <div
            key={key}
            role="status"
            className={cn(
              'pointer-events-auto rounded-lg bg-topbar p-3 text-topbar-foreground shadow-overlay',
              leaving ? 'animate-leave' : 'animate-enter',
            )}
          >
            <div className="flex items-start gap-2">
              <p className="min-w-0 flex-1 font-medium">
                <span lang="en" className="mr-1.5 text-topbar-foreground/70 tabular-nums">
                  {event.number}
                </span>
                {sentence(event)}
              </p>
              <button
                type="button"
                aria-label={t('dismiss')}
                onClick={() => leave(key)}
                className="relative -m-1 rounded-md p-1 text-topbar-foreground/70 transition-colors duration-150 ease-standard after:absolute after:top-1/2 after:left-1/2 after:size-10 after:-translate-1/2 hover:bg-topbar-hover hover:text-topbar-foreground"
              >
                <X className="size-4" aria-hidden />
              </button>
            </div>
            <Link
              href={`/transfers/${event.transferId}`}
              onClick={() => leave(key)}
              className="mt-2 inline-block font-medium underline underline-offset-2"
            >
              {t('open')}
            </Link>
          </div>
        ))}
      </div>
    </>
  );
}
