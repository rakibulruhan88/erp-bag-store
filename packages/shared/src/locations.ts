import { z } from 'zod';
import { locationMarkSchema } from './location-marks.js';
import { locationSchema } from './users.js';

/**
 * Stores, the warehouse and the factory: added, renamed and closed by the
 * owner from Settings. A place is closed, never deleted, once anything has
 * happened there, so its sales, stock history and audit trail stay whole.
 */

/** Kinds of place that can be added. There is one head office, made at setup. */
export const NEW_LOCATION_TYPES = ['STORE', 'WAREHOUSE', 'FACTORY'] as const;

/**
 * A place's code goes into document numbers, so it never changes once given:
 * capital letters and digits, starting with a letter, at most ten.
 */
export const LOCATION_CODE_PATTERN = /^[A-Z][A-Z0-9]{0,9}$/;

const name = z.string().trim().min(2, 'Give the place a name').max(100);
/** Printed on this place's receipts; empty: the business's own is used. */
const phone = z.string().trim().max(30);
const address = z.string().trim().max(200);

export const createLocationSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(LOCATION_CODE_PATTERN, 'A code is a letter, then up to nine letters or digits'),
  name,
  type: z.enum(NEW_LOCATION_TYPES),
  mark: locationMarkSchema.nullable(),
  phone,
  address,
});
export type CreateLocationInput = z.infer<typeof createLocationSchema>;

/** Everything but the code and the kind, which never change. */
export const updateLocationSchema = z.object({
  name,
  mark: locationMarkSchema.nullable(),
  phone,
  address,
});
export type UpdateLocationInput = z.infer<typeof updateLocationSchema>;

/** A place as the settings page shows it. */
export const managedLocationSchema = locationSchema.extend({
  isActive: z.boolean(),
  phone: z.string(),
  address: z.string(),
  /** Anything has happened there: it can be closed, not deleted. */
  used: z.boolean(),
});
export type ManagedLocation = z.infer<typeof managedLocationSchema>;

export const managedLocationListSchema = z.object({
  locations: z.array(managedLocationSchema),
});
export type ManagedLocationList = z.infer<typeof managedLocationListSchema>;
