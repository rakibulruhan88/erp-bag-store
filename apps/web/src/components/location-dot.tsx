'use client';

import type { LocationMark, LocationMarks } from '@bag-erp/shared';
import { createContext, useContext, useMemo } from 'react';
import { cn } from '@/lib/cn';

const MarksContext = createContext<ReadonlyMap<string, LocationMark>>(new Map());

/** Each place's colour, read once by the app shell and shared with every screen. */
export function LocationMarksProvider({
  marks,
  children,
}: {
  marks: LocationMarks['marks'];
  children: React.ReactNode;
}) {
  const byId = useMemo(
    () => new Map(marks.map((entry) => [entry.locationId, entry.mark])),
    [marks],
  );
  return <MarksContext.Provider value={byId}>{children}</MarksContext.Provider>;
}

const TAG_CLASS: Record<LocationMark, string> = {
  blue: 'text-mark-blue',
  teal: 'text-mark-teal',
  green: 'text-mark-green',
  amber: 'text-mark-amber',
  orange: 'text-mark-orange',
  pink: 'text-mark-pink',
  violet: 'text-mark-violet',
  slate: 'text-mark-slate',
};

/**
 * A hang tag in one colour, like the price tag on a bag: cut corners, a punched
 * hole. Also the swatch in the owner's colour picker.
 */
export function MarkSwatch({ mark, className }: { mark: LocationMark; className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 20 14"
      className={cn('inline-block h-3 w-4.5 shrink-0 fill-current', TAG_CLASS[mark], className)}
    >
      <path
        fillRule="evenodd"
        d="M6 0h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-1.5-.7L.6 8.6a2.4 2.4 0 0 1 0-3.2L4.5 .7A2 2 0 0 1 6 0Zm.2 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z"
      />
    </svg>
  );
}

/**
 * The place's hang tag, in its colour, set beside its name. The name is always
 * written too: the colour helps the eye, it never stands alone. Nothing is
 * drawn for a place without a colour.
 */
export function LocationDot({ locationId, className }: { locationId: string; className?: string }) {
  const mark = useContext(MarksContext).get(locationId);
  return mark ? <MarkSwatch mark={mark} className={className} /> : null;
}
