import { db } from '../repositories/base.repository.js';
import { AppError, notFound } from '../utils/errors.js';
import { audit } from './audit.service.js';

const safe = (value: any) => value ? { id: value.id, status: value.status, notes: value.notes, reviewedAt: value.reviewedAt, reviewer: value.reviewer?.employee ? { id: value.reviewer.employee.id, name: value.reviewer.employee.name } : null } : null;
const include = { reviewer: { select: { employee: { select: { id: true, name: true } } } } } as const;
export async function get(ticketId: string) { const ticket = await db.ticket.findUnique({ where: { id: ticketId }, select: { id: true, status: true } }); if (!ticket) throw notFound('Ticket not found'); return safe(await db.ticketQualityCheck.findUnique({ where: { ticketId }, include })); }
export async function review(ticketId: string, reviewerId: string, input: { status: 'PASSED' | 'FAILED'; notes?: string }, meta: any) {
  const ticket = await db.ticket.findUnique({ where: { id: ticketId }, select: { id: true, status: true, customerId: true } }); if (!ticket) throw notFound('Ticket not found'); if (ticket.status !== 'RESOLVED') throw new AppError(400, 'Quality check is available only after task resolution');
  const existing = await db.ticketQualityCheck.findUnique({ where: { ticketId } }); const value = await db.ticketQualityCheck.upsert({ where: { ticketId }, create: { ticketId, status: input.status, notes: input.notes?.trim() || null, reviewerId, reviewedAt: new Date() }, update: { status: input.status, notes: input.notes?.trim() || null, reviewerId, reviewedAt: new Date() }, include });
  if (input.status === 'FAILED') await db.ticket.update({ where: { id: ticketId }, data: { status: 'IN_PROGRESS', resolvedAt: null } });
  await audit({ ...meta, module: 'ticket', action: 'QUALITY_CHECK', recordId: ticketId, oldValue: existing ? { status: existing.status, notes: existing.notes } : null, newValue: { status: input.status, reviewerId, customerId: ticket.customerId, returnedForCorrection: input.status === 'FAILED' } }); return safe(value);
}
