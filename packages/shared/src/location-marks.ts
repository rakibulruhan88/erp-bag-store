import { z } from 'zod';

/**
 * A colour for each place (store, warehouse, factory), shown as a small dot
 * beside its name, so a busy screen tells the stores apart at a glance. The
 * name is always written next to it: the colour only helps, never replaces it.
 * Each colour is chosen for light and dark and checked against every theme's
 * surfaces (3:1, as for any mark that is not text).
 */
export const LOCATION_MARKS = [
  'blue',
  'teal',
  'green',
  'amber',
  'orange',
  'pink',
  'violet',
  'slate',
] as const;
export type LocationMark = (typeof LOCATION_MARKS)[number];
export const locationMarkSchema = z.enum(LOCATION_MARKS);

export const LOCATION_MARK_COLORS: Record<LocationMark, { light: string; dark: string }> = {
  blue: { light: '#2563eb', dark: '#60a5fa' },
  teal: { light: '#0f766e', dark: '#2dd4bf' },
  green: { light: '#15803d', dark: '#4ade80' },
  amber: { light: '#b45309', dark: '#fbbf24' },
  orange: { light: '#c2410c', dark: '#fb923c' },
  pink: { light: '#db2777', dark: '#f472b6' },
  violet: { light: '#7c3aed', dark: '#a78bfa' },
  slate: { light: '#64748b', dark: '#94a3b8' },
};

export const setLocationMarkSchema = z.object({ mark: locationMarkSchema.nullable() });
export type SetLocationMarkInput = z.infer<typeof setLocationMarkSchema>;

export const locationMarksSchema = z.object({
  marks: z.array(z.object({ locationId: z.string(), mark: locationMarkSchema })),
});
export type LocationMarks = z.infer<typeof locationMarksSchema>;
