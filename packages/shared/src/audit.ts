import { z } from 'zod';
import { paginationQuerySchema, pageSchema } from './pagination.js';

const day = z.iso.date();

export const auditListQuerySchema = paginationQuerySchema.extend({
  /** Exact action, or a module prefix ending in a dot: `auth.` matches `auth.sign_in`. */
  action: z.string().trim().max(60).optional(),
  actorUserId: z.uuid().optional(),
  /** Inclusive days, in the business's own time zone. */
  from: day.optional(),
  to: day.optional(),
});
export type AuditListQuery = z.infer<typeof auditListQuerySchema>;

/** The same filters, for the whole trail as a CSV file (up to `AUDIT_EXPORT_LIMIT` rows). */
export const auditExportQuerySchema = auditListQuerySchema.omit({ page: true, pageSize: true });
export type AuditExportQuery = z.infer<typeof auditExportQuerySchema>;
export const AUDIT_EXPORT_LIMIT = 50_000;

export const auditEntrySchema = z.object({
  id: z.uuid(),
  occurredAt: z.string(),
  action: z.string(),
  actor: z.object({ id: z.uuid(), username: z.string(), fullName: z.string() }).nullable(),
  entityType: z.string().nullable(),
  entityId: z.string().nullable(),
  before: z.unknown().nullable(),
  after: z.unknown().nullable(),
  ip: z.string().nullable(),
  userAgent: z.string().nullable(),
  requestId: z.string().nullable(),
});
export type AuditEntry = z.infer<typeof auditEntrySchema>;

export const auditPageSchema = pageSchema(auditEntrySchema);
export type AuditPage = z.infer<typeof auditPageSchema>;
