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

const DOT_CLASS: Record<LocationMark, string> = {
  blue: 'bg-mark-blue',
  teal: 'bg-mark-teal',
  green: 'bg-mark-green',
  amber: 'bg-mark-amber',
  orange: 'bg-mark-orange',
  pink: 'bg-mark-pink',
  violet: 'bg-mark-violet',
  slate: 'bg-mark-slate',
};

/** The dot drawn in one colour, for the owner's colour picker. */
export function MarkSwatch({ mark, className }: { mark: LocationMark; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn('inline-block size-2 shrink-0 rounded-full', DOT_CLASS[mark], className)}
    />
  );
}

/**
 * A small dot in the place's colour, set beside its name. The name is always
 * written too: the colour helps the eye, it never stands alone. Nothing is
 * drawn for a place without a colour.
 */
export function LocationDot({ locationId, className }: { locationId: string; className?: string }) {
  const mark = useContext(MarksContext).get(locationId);
  return mark ? <MarkSwatch mark={mark} className={className} /> : null;
}
