'use client';

import { useLocale } from 'next-intl';
import type { CSSProperties } from 'react';
import { formatMoney } from '@/lib/format';
import { Barcode } from './barcode';

/** Roll sizes in millimetres, in the order they are offered; A4 is a sheet of 3 × 8. */
export const LABEL_SIZES = {
  roll50: { width: 50, height: 25 },
  roll50x30: { width: 50, height: 30 },
  roll40: { width: 40, height: 20 },
  roll38: { width: 38, height: 25 },
  roll62: { width: 62, height: 29 },
  a4: { width: 70, height: 37 },
} as const;

export type LabelSize = keyof typeof LABEL_SIZES;

export interface LabelOptions {
  size: LabelSize;
  showName: boolean;
  showPrice: boolean;
  showCode: boolean;
  /** The business's name along the top. */
  showShop: boolean;
}

export interface LabelContent {
  key: string;
  name: string;
  /** "Black / Large", or empty for a product of one kind. */
  kind: string;
  code: string;
  retailPrice: string;
}

/** Type sizes for a label of this height: the smallest rolls get the smallest text. */
const TEXT = {
  tiny: { shop: 'text-[5pt]', name: 'text-[6pt]', line: 'text-[5.5pt]', code: 'text-[5.5pt]' },
  normal: { shop: 'text-[5.5pt]', name: 'text-[7pt]', line: 'text-[6.5pt]', code: 'text-[6.5pt]' },
  roomy: { shop: 'text-[7pt]', name: 'text-[9pt]', line: 'text-[8pt]', code: 'text-[8pt]' },
} as const;

/** One label at its real size in millimetres, the same on screen and paper. */
export function Label({
  label,
  options,
  shopName,
}: {
  label: LabelContent;
  options: LabelOptions;
  shopName: string;
}) {
  const locale = useLocale();
  const { width, height } = LABEL_SIZES[options.size];
  const text = TEXT[height > 30 ? 'roomy' : height <= 22 ? 'tiny' : 'normal'];
  const style: CSSProperties = { width: `${width}mm`, height: `${height}mm` };

  return (
    <div
      style={style}
      className="flex flex-col overflow-hidden bg-white px-[2mm] py-[1.5mm] text-black"
    >
      {options.showShop && shopName ? (
        <p className={`truncate text-center leading-tight tracking-wide ${text.shop}`}>
          {shopName}
        </p>
      ) : null}
      {options.showName ? (
        <p className={`truncate leading-tight font-semibold ${text.name}`}>{label.name}</p>
      ) : null}
      {label.kind || options.showPrice ? (
        <p className={`flex justify-between gap-2 leading-tight ${text.line}`}>
          <span className="truncate">{label.kind}</span>
          {options.showPrice ? (
            <span className="shrink-0 font-semibold tabular-nums">
              {formatMoney(label.retailPrice, locale)}
            </span>
          ) : null}
        </p>
      ) : null}
      <Barcode value={label.code} className="mt-[0.8mm] min-h-0 w-full flex-1" />
      {options.showCode ? (
        <p lang="en" className={`mt-[0.3mm] text-center font-mono leading-none ${text.code}`}>
          {label.code}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Every label, laid out for paper: one per page on a roll, a grid of 3 × 8 on
 * an A4 sheet. The page size is set to match, so the printer's own margins
 * do not shift the labels.
 */
export function LabelSheet({
  labels,
  options,
  shopName,
}: {
  labels: LabelContent[];
  options: LabelOptions;
  shopName: string;
}) {
  const { width, height } = LABEL_SIZES[options.size];
  const sheet = options.size === 'a4';
  const page = sheet ? 'size: A4; margin: 0;' : `size: ${width}mm ${height}mm; margin: 0;`;

  return (
    <>
      <style>{`@page { ${page} } @media print { html, body { background: #fff; } }`}</style>
      {sheet ? (
        <div className="grid grid-cols-[repeat(3,70mm)] content-start">
          {labels.map((label) => (
            <Label key={label.key} label={label} options={options} shopName={shopName} />
          ))}
        </div>
      ) : (
        labels.map((label) => (
          <div key={label.key} className="break-after-page">
            <Label label={label} options={options} shopName={shopName} />
          </div>
        ))
      )}
    </>
  );
}
