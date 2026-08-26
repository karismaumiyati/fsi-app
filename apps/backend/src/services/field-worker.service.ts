import { db } from '../repositories/base.repository.js';
import { audit } from './audit.service.js';
import { AppError, notFound } from '../utils/errors.js';
import * as documents from './ticket-documentation.service.js';

type Access = { network: boolean; pppoe: boolean };
const completionStatuses = new Set(['RESOLVED', 'CLOSED']);
const customerSelect = (access: Access) => ({ id: true, name: true, address: true, latitude: true, longitude: true, subscriptions: { where: { isActive: true }, take: 1, select: { package: { select: { name: true, downloadMbps: true, uploadMbps: true } } } }, pppoeAccounts: access.network || access.pppoe ? { select: { username: true, status: true, network: { select: { name: true, status: true } } } } : false });
const safe = (ticket: any, access: Access) => { const account = ticket.customer.pppoeAccounts?.[0]; return { id: ticket.id, number: ticket.number, title: ticket.subject, type: ticket.category, description: ticket.description, priority: ticket.priority, status: ticket.status, createdAt: ticket.createdAt, updatedAt: ticket.updatedAt, resolvedAt: ticket.resolvedAt, customer: { id: ticket.customer.id, name: ticket.customer.name, address: ticket.customer.address, latitude: ticket.customer.latitude === null ? null : Number(ticket.customer.latitude), longitude: ticket.customer.longitude === null ? null : Number(ticket.customer.longitude), package: ticket.customer.subscriptions[0]?.package ? { name: ticket.customer.subscriptions[0].package.name, downloadMbps: ticket.customer.subscriptions[0].package.downloadMbps, uploadMbps: ticket.customer.subscriptions[0].package.uploadMbps } : null, ...(access.network && account ? { network: { name: account.network.name, status: account.network.status } } : {}), ...(access.pppoe && account ? { pppoe: { username: account.username, status: account.status } } : {}) } }; };
export async function list(userId: string, access: Access, query: { page: number; limit: number; status?: string; search?: string; sortOrder: 'asc'|'desc' }) { const where: any = { assignments: { some: { userId } }, ...(query.status ? { status: query.status } : {}), ...(query.search ? { OR: [{ number: { contains: query.search } }, { subject: { contains: query.search } }, { customer: { name: { contains: query.search } } }] } : {}) }; const [rows,total] = await Promise.all([db.ticket.findMany({ where, skip: (query.page - 1) * query.limit, take: query.limit, orderBy: { updatedAt: query.sortOrder }, include: { customer: { select: customerSelect(access) } } }), db.ticket.count({ where })]); return { data: rows.map(row => safe(row, access)), meta: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) } }; }
export async function get(id: string, userId: string, access: Access) { const value = await db.ticket.findFirst({ where: { id, assignments: { some: { userId } } }, include: { customer: { select: customerSelect(access) } } }); if (!value) throw notFound('Assigned task not found'); return safe(value, access); }
export async function update(id: string, userId: string, input: { status?: 'IN_PROGRESS' | 'RESOLVED'; note?: string }, access: Access, meta: any) {
  const existing = await db.ticket.findFirst({ where: { id, assignments: { some: { userId } } }, select: { id: true, status: true, category: true, customerId: true, customer: { select: { status: true } } } });
  if (!existing) throw notFound('Assigned task not found');
  const status = input.status;
  if (status && !({ ASSIGNED: ['IN_PROGRESS'], IN_PROGRESS: ['RESOLVED'] } as any)[existing.status]?.includes(status)) throw new AppError(400, `Task cannot transition from ${existing.status} to ${status}`);
  if (status === 'RESOLVED' && !input.note?.trim()) throw new AppError(400, 'A resolution note is required when resolving a task');
  await db.$transaction(async tx => {
    if (status) await tx.ticket.update({ where: { id }, data: { status, resolvedAt: completionStatuses.has(status) ? new Date() : null } });
    if (status === 'RESOLVED' && existing.category === 'INSTALASI' && existing.customer.status !== 'ACTIVE') {
      await tx.customer.update({ where: { id: existing.customerId }, data: { status: 'ACTIVE', installationDate: new Date() } });
      await audit({ ...meta, module: 'customer', action: 'INSTALLATION_COMPLETED', recordId: existing.customerId, oldValue: { status: existing.customer.status }, newValue: { status: 'ACTIVE', ticketId: id } }, tx);
    }
    if (input.note?.trim()) await tx.ticketComment.create({ data: { ticketId: id, userId, message: input.note.trim() } });
    await audit({ ...meta, module: 'ticket', action: 'FIELD_UPDATE', recordId: id, oldValue: { status: existing.status }, newValue: { status: status ?? existing.status, noteAdded: !!input.note?.trim() } }, tx);
  });
  return get(id, userId, access);
}
async function assigned(id:string,userId:string){const value=await db.ticket.findFirst({where:{id,assignments:{some:{userId}}},select:{id:true}});if(!value)throw notFound('Assigned task not found');}
export async function listDocuments(id:string,userId:string){await assigned(id,userId);return documents.list(id)}
export async function uploadDocument(id:string,userId:string,input:any,meta:any){await assigned(id,userId);return documents.upload(id,userId,input,meta)}
