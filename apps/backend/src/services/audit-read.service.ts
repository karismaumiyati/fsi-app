import { db } from '../repositories/base.repository.js';
import { AppError, notFound } from '../utils/errors.js';
import { scrubAuditValue } from './audit.service.js';

export const auditResources = ['customer', 'ticket', 'employee'] as const;
export type AuditResource = typeof auditResources[number];
type Auth = { id: string; permissions: string[] };
const has = (auth: Auth, permission: string) => auth.permissions.includes('*') || auth.permissions.includes(permission);
const adminAudit = (auth: Auth) => has(auth, 'audit.view');

async function ensureReadable(resource: AuditResource, id: string, auth: Auth) {
  if (resource === 'customer') {
    const customer = await db.customer.findFirst({ where: { id, deletedAt: null }, select: { id: true } });
    if (!customer) throw notFound('Customer not found');
    if (adminAudit(auth)) return;
    const linked = await db.user.findFirst({ where: { id: auth.id, customerId: id, status: 'ACTIVE' }, select: { id: true } });
    if (!has(auth, 'customer.portal_view') || !linked) throw new AppError(403, 'Insufficient permission');
    return;
  }
  if (resource === 'ticket') {
    const ticket = await db.ticket.findUnique({ where: { id }, select: { id: true } });
    if (!ticket) throw notFound('Ticket not found');
    if (adminAudit(auth)) return;
    const assigned = await db.ticketAssignment.findFirst({ where: { ticketId: id, userId: auth.id }, select: { ticketId: true } });
    if (!has(auth, 'ticket.view') || !assigned) throw new AppError(403, 'Insufficient permission');
    return;
  }
  const employee = await db.employee.findUnique({ where: { id }, select: { id: true, userId: true } });
  if (!employee) throw notFound('Employee not found');
  if (!adminAudit(auth) && (!has(auth, 'employee.view') || employee.userId !== auth.id)) throw new AppError(403, 'Insufficient permission');
}

export async function readAuditHistory(resource: AuditResource, id: string, query: { page: number; limit: number }, auth: Auth) {
  if (!(auditResources as readonly string[]).includes(resource)) throw new AppError(400, 'Invalid audit resource type');
  await ensureReadable(resource, id, auth);
  const where = { module: resource, recordId: id };
  const [rows, total] = await Promise.all([
    db.auditLog.findMany({ where, skip: (query.page - 1) * query.limit, take: query.limit, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], include: { user: { select: { username: true, employee: { select: { name: true } } } } } }),
    db.auditLog.count({ where }),
  ]);
  return { data: rows.map((row: any) => ({ id: row.id, resourceType: resource, resourceId: id, action: row.action, actor: row.user?.employee?.name || row.user?.username || null, createdAt: row.createdAt, details: { oldValue: scrubAuditValue(row.oldValue), newValue: scrubAuditValue(row.newValue) } })), meta: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) } };
}
