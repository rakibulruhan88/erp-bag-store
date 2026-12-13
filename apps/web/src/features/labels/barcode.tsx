'use client';

import JsBarcode from 'jsbarcode';
import { useLayoutEffect, useRef } from 'react';

/** Narrow bars, in drawing units; the label's width scales the whole symbol. */
const MODULE = 2;

/**
 * A Code 128 barcode that stretches to the width of its box. Only the bars
 * are drawn: the text under them is the label's job, so it stays sharp at any
 * size. Ten modules of white on each side let scanners find the edges.
 */
export function Barcode({ value, className }: { value: string; className?: string }) {
  const ref = useRef<SVGSVGElement>(null);

  useLayoutEffect(() => {
    const svg = ref.current;
    if (!svg) {
      return;
    }
    JsBarcode(svg, value, {
      format: 'CODE128',
      width: MODULE,
      height: 100,
      margin: 0,
      marginLeft: 10 * MODULE,
      marginRight: 10 * MODULE,
      displayValue: false,
      background: '#ffffff',
      lineColor: '#000000',
    });
    const width = Number.parseFloat(svg.getAttribute('width') ?? '0');
    const height = Number.parseFloat(svg.getAttribute('height') ?? '0');
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.removeAttribute('width');
    svg.removeAttribute('height');
    // Only the width scales unevenly, and evenly across all bars, so the
    // bar-to-space ratios a scanner reads are kept.
    svg.setAttribute('preserveAspectRatio', 'none');
  }, [value]);

  return <svg ref={ref} role="img" aria-label={value} className={className} />;
}
