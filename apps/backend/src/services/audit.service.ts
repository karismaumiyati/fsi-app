import { db } from '../repositories/base.repository.js';
const secretKeys = new Set(['password', 'passwordhash', 'refreshtoken', 'token', 'secret', 'authorization', 'authorizationheader', 'authentication', 'cookie', 'set-cookie', 'encryptedpassword', 'encryptedcredential', 'encryptedconfig', 'encryptedpppoepassword']);
export const scrubAuditValue = (value: unknown): unknown => {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(scrubAuditValue);
  if ('toJSON' in value && typeof (value as { toJSON?: unknown }).toJSON === 'function') return scrubAuditValue((value as { toJSON: () => unknown }).toJSON());
  return Object.fromEntries(Object.entries(value as Record<string, unknown>).filter(([key]) => !secretKeys.has(key.toLowerCase())).map(([key, item]) => [key, scrubAuditValue(item)]));
};
export async function audit(input: { userId?: string; ipAddress?: string; userAgent?: string; module: string; action: string; recordId?: string; oldValue?: unknown; newValue?: unknown; requestId?: string }, client:Pick<typeof db,'auditLog'>=db) { return client.auditLog.create({ data: { ...input, oldValue: scrubAuditValue(input.oldValue) as any, newValue: scrubAuditValue(input.newValue) as any } }); }
