import { hasPermission, PERMISSIONS, type StockTransfer } from '@bag-erp/shared';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getFormatter, getTranslations } from 'next-intl/server';
import { AccessDenied } from '@/components/ui/access-denied';
import { ButtonLink } from '@/components/ui/button-link';
import { Card } from '@/components/ui/card';
import { CancelTransferButton } from '@/features/transfers/cancel-transfer-button';
import { TransferKindTag, TransferStatusBadge } from '@/features/transfers/statuses';
import {
  ApproveTransferButton,
  ResolveCard,
  TransferWorkbench,
} from '@/features/transfers/transfer-workbench';
import { serverApi } from '@/lib/api';
import { requireUser } from '@/lib/session';
import { LocationDot } from '@/components/location-dot';

const UUID = /^[0-9a-f-]{36}$/i;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('transfers');
  return { title: t('title') };
}

export default async function TransferPage({ params }: { params: Promise<{ id: string }> }) {
  const [t, format, me, { id }] = await Promise.all([
    getTranslations(),
    getFormatter(),
    requireUser(),
    params,
  ]);
  if (!hasPermission(me, PERMISSIONS.TRANSFER_VIEW)) {
    return <AccessDenied />;
  }
  if (!UUID.test(id)) {
    notFound();
  }
  const api = await serverApi();
  const { data: row } = await api.GET('/api/v1/stock-transfers/{id}', {
    params: { path: { id } },
  });
  if (!row) {
    notFound();
  }
  const transfer: StockTransfer = row;
  const when = (at: string) =>
    format.dateTime(new Date(at), { dateStyle: 'medium', timeStyle: 'short' });
  const declining =
    transfer.requestedBy?.id !== me.id &&
    hasPermission(me, PERMISSIONS.TRANSFER_SEND, transfer.from.id);
  const waiting = waitingLine(await getTranslations('transfers'), transfer);

  const steps: Array<{ label: string; at: string; detail?: string | null }> = [
    {
      label: t('transfers.stepRequested', { who: transfer.requestedBy?.fullName ?? '—' }),
      at: transfer.requestedAt,
    },
    ...(transfer.approved
      ? [
          {
            label: t('transfers.stepApproved', { who: transfer.approved.by?.fullName ?? '—' }),
            at: transfer.approved.at,
          },
        ]
      : []),
    ...(transfer.dispatched
      ? [
          {
            label: t('transfers.stepDispatched', { who: transfer.dispatched.by?.fullName ?? '—' }),
            at: transfer.dispatched.at,
          },
        ]
      : []),
    ...(transfer.received
      ? [
          {
            label: t('transfers.stepReceived', { who: transfer.received.by?.fullName ?? '—' }),
            at: transfer.received.at,
            detail: transfer.receiveNote,
          },
        ]
      : []),
    ...(transfer.cancelled
      ? [
          {
            label: t('transfers.stepCancelled', { who: transfer.cancelled.by?.fullName ?? '—' }),
            at: transfer.cancelled.at,
            detail: transfer.cancelled.reason,
          },
        ]
      : []),
    ...(transfer.resolved
      ? [
          {
            label: t('transfers.stepResolved', { who: transfer.resolved.by?.fullName ?? '—' }),
            at: transfer.resolved.at,
            detail: [
              t(`transfers.resolutionNames.${transfer.resolved.resolution}`),
              transfer.resolved.note,
            ]
              .filter(Boolean)
              .join(': '),
          },
        ]
      : []),
  ];

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
        <ButtonLink
          href="/transfers"
          variant="ghost"
          size="icon"
          className="-ml-1.5"
          aria-label={t('transfers.title')}
        >
          <ArrowLeft aria-hidden />
        </ButtonLink>
        <h1 lang="en" className="tabular-nums text-xl font-semibold tracking-tight">
          {transfer.number}
        </h1>
        <TransferStatusBadge status={transfer.status} discrepancy={transfer.discrepancy} />
        <TransferKindTag kind={transfer.kind} />
        <span className="ml-auto flex flex-wrap items-center gap-2 max-md:w-full max-md:*:grow">
          {transfer.can.cancel ? (
            <CancelTransferButton
              transferId={transfer.id}
              number={transfer.number}
              declining={declining}
            />
          ) : null}
          {transfer.can.approve ? <ApproveTransferButton transferId={transfer.id} /> : null}
        </span>
      </div>
      <p className="mb-4 flex flex-wrap items-center gap-1.5 text-base">
        <span className="inline-flex items-center gap-1.5 font-medium">
          <LocationDot locationId={transfer.from.id} />
          {transfer.from.name}
        </span>
        <ArrowRight className="size-4 text-muted-foreground" aria-hidden />
        <span className="inline-flex items-center gap-1.5 font-medium">
          <LocationDot locationId={transfer.to.id} />
          {transfer.to.name}
        </span>
        {waiting ? <span className="ml-2 text-muted-foreground">{waiting}</span> : null}
      </p>
      <div className="grid items-start gap-4 lg:grid-cols-main-aside">
        <div className="min-w-0 space-y-4">
          <TransferWorkbench key={transfer.updatedAt} transfer={transfer} />
          {transfer.can.resolve ? <ResolveCard transfer={transfer} /> : null}
        </div>
        <Card className="min-w-0 p-4">
          <h2 className="mb-3 text-sm font-semibold">{t('transfers.timeline')}</h2>
          {transfer.note ? (
            <p className="mb-3 rounded-md bg-surface-muted px-3 py-2">{transfer.note}</p>
          ) : null}
          <ol>
            {steps.map((step, index) => (
              <li key={`${step.label}${step.at}`} className="flex gap-3">
                <span aria-hidden className="flex flex-col items-center pt-2">
                  <span className="size-2 shrink-0 rounded-full bg-muted-foreground" />
                  {index < steps.length - 1 ? (
                    <span className="mt-1 w-px flex-1 bg-border" />
                  ) : null}
                </span>
                <div className="min-w-0 pb-3">
                  <p>{step.label}</p>
                  <p className="text-xs text-muted-foreground tabular-nums">{when(step.at)}</p>
                  {step.detail ? (
                    <p className="mt-0.5 text-muted-foreground">{step.detail}</p>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
        </Card>
      </div>
    </>
  );
}

/** What the transfer waits for, when the signed-in user cannot take that step. */
function waitingLine(
  t: Awaited<ReturnType<typeof getTranslations<'transfers'>>>,
  transfer: StockTransfer,
): string | null {
  const { can } = transfer;
  if (can.approve || can.dispatch || can.receive || can.resolve) {
    return null;
  }
  if (transfer.discrepancy === 'OPEN') {
    return t('waitingResolve', { place: transfer.to.name });
  }
  if (transfer.status === 'REQUESTED' && transfer.kind === 'STANDARD') {
    return t('waitingApproval');
  }
  if (transfer.status === 'APPROVED' || transfer.status === 'REQUESTED') {
    return t('waitingSend', { place: transfer.from.name });
  }
  if (transfer.status === 'DISPATCHED') {
    return t('waitingReceive', { place: transfer.to.name });
  }
  return null;
}
