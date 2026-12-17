'use client';

import { Portal } from 'radix-ui';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { PrintedLogo, useBrandName } from '@/components/brand';
import { cn } from '@/lib/cn';

export interface ReceiptBusiness {
  name: string;
  phone: string;
  address: string;
}

export const A4 = `@page { size: A4; margin: 14mm; } @media print { html, body { background: #fff; } }`;

const ROLL_MM = 80;
const MARGIN_MM = 4;
const PX_PER_MM = 96 / 25.4;

/** How tall the content is on paper, in mm: laid out once, unseen, at the paper's width. */
function heightOnRoll(content: HTMLElement): number {
  const root = document.documentElement;
  const screenSize = root.style.fontSize;
  const copy = content.cloneNode(true);
  const box = document.createElement('div');
  box.style.cssText = `position:absolute;visibility:hidden;width:${ROLL_MM - 2 * MARGIN_MM}mm`;
  box.append(copy);
  // Paper is always at 100% text size, whatever this person reads at.
  root.style.fontSize = '100%';
  document.body.append(box);
  const height = box.getBoundingClientRect().height / PX_PER_MM;
  box.remove();
  root.style.fontSize = screenSize;
  return height;
}

/**
 * Something printed on the counter's 80 mm roll. A page rule needs a real
 * height (`80mm auto` is not valid and is ignored), so the content is measured
 * and the page cut to it: no blank tail on the roll, and a PDF of the right size.
 */
export function Roll({ children }: { children: ReactNode }) {
  return (
    <Portal.Root className="print-root">
      <MeasuredRoll>{children}</MeasuredRoll>
    </Portal.Root>
  );
}

/** Inside the portal, which mounts a moment later: only then is there something to measure. */
function MeasuredRoll({ children }: { children: ReactNode }) {
  const content = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLStyleElement>(null);

  useLayoutEffect(() => {
    if (!content.current || !page.current) {
      return;
    }
    // A little to spare, so rounding never pushes the last line to a second page.
    const height = Math.ceil(heightOnRoll(content.current) + 2 * MARGIN_MM + 2);
    page.current.textContent = `@page { size: ${ROLL_MM}mm ${height}mm; margin: ${MARGIN_MM}mm; } @media print { html, body { background: #fff; } }`;
  });

  return (
    <>
      <style ref={page} />
      <div ref={content} className="w-full px-0.5 text-xs leading-snug text-black">
        {children}
      </div>
    </>
  );
}

/** The shop at the head of anything printed on the roll. */
export function RollHead({ business, title }: { business: ReceiptBusiness; title?: string }) {
  const brandName = useBrandName();
  return (
    <header className="text-center">
      <PrintedLogo className="mx-auto mb-1.5 h-14 max-w-44 grayscale" />
      <p className="text-lg leading-tight font-semibold">{business.name || brandName}</p>
      {business.address ? <p className="mt-0.5">{business.address}</p> : null}
      {business.phone ? <p className="tabular-nums">{business.phone}</p> : null}
      {title ? <p className="mt-2 text-sm font-semibold">{title}</p> : null}
    </header>
  );
}

/** The shop on the left, what the paper is on the right. */
export function SheetHead({
  business,
  title,
  voided,
}: {
  business: ReceiptBusiness;
  title: string;
  voided: string | null;
}) {
  const brandName = useBrandName();
  return (
    <header className="flex items-start justify-between gap-10">
      <div className="flex items-start gap-4">
        <PrintedLogo className="h-16 max-w-40" />
        <div>
          <p className="text-2xl leading-tight font-semibold">{business.name || brandName}</p>
          {business.address ? <p className="mt-1 max-w-72">{business.address}</p> : null}
          {business.phone ? <p className="tabular-nums">{business.phone}</p> : null}
        </div>
      </div>
      <div className="text-right">
        <p className="text-2xl leading-tight">{title}</p>
        {voided ? <VoidMark>{voided}</VoidMark> : null}
      </div>
    </header>
  );
}

/** A cancelled sale printed again must never pass for a good one. */
export function VoidMark({ children }: { children: ReactNode }) {
  return (
    <p className="mt-1.5 inline-block border-2 border-black px-3 py-0.5 text-lg font-semibold">
      {children}
    </p>
  );
}

/** The amount that matters, on a bag's hang tag. Drawn as a line, so it prints on any printer. */
export function TotalTag({
  label,
  value,
  className,
}: {
  label: string;
  value: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'relative flex items-center justify-between gap-3 py-2 pr-3.5 pl-9 break-inside-avoid',
        className,
      )}
    >
      <svg
        aria-hidden
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="absolute inset-0 size-full"
      >
        <path
          d="M6 1.5H99.3V98.5H6L0.7 72V28Z"
          fill="none"
          stroke="#000"
          strokeWidth="1.75"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <span
        aria-hidden
        className="absolute top-1/2 left-4 size-2.5 -translate-y-1/2 rounded-full border-2 border-black"
      />
      <span className="relative font-medium">{label}</span>
      <span className="relative text-2xl leading-none font-semibold whitespace-nowrap tabular-nums">
        {value}
      </span>
    </div>
  );
}

export function PaperRow({
  term,
  value,
  strong = false,
}: {
  term: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <div className={cn('flex justify-between gap-3', strong && 'font-semibold')}>
      <dt>{term}</dt>
      <dd className="whitespace-nowrap tabular-nums">{value}</dd>
    </div>
  );
}
