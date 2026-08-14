import { db } from '../repositories/base.repository.js';
import { AppError, notFound } from '../utils/errors.js';
import { audit } from './audit.service.js';

const openStatuses = new Set(['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'PENDING']);
const ticketNumber = () => `TKT-${new Date().toISOString().slice(0, 4)}-${Date.now().toString().slice(-8)}`;

async function planRows() {
  const plans = await db.installationPlan.findMany({ orderBy: { createdAt: 'desc' } });
  const [customers, odps, tickets, users] = await Promise.all([
    db.customer.findMany({ where: { id: { in: plans.map(plan => plan.customerId) } }, select: { id: true, code: true, name: true, address: true, latitude: true, longitude: true } }),
    db.networkNode.findMany({ where: { id: { in: plans.map(plan => plan.odpId) } }, select: { id: true, code: true, name: true, capacityPorts: true, odcId: true } }),
    db.ticket.findMany({ where: { id: { in: plans.map(plan => plan.ticketId) } }, select: { id: true, number: true, status: true } }),
    db.user.findMany({ where: { id: { in: plans.flatMap(plan => plan.technicianUserId ? [plan.technicianUserId] : []) } }, select: { id: true, username: true, employee: { select: { name: true } } } }),
  ]);
  const byId = (rows: any[]) => new Map(rows.map(row => [row.id, row]));
  const customer = byId(customers), odp = byId(odps), ticket = byId(tickets), user = byId(users);
  return plans.map(plan => ({ ...plan, customer: customer.get(plan.customerId) || null, odp: odp.get(plan.odpId) || null, ticket: ticket.get(plan.ticketId) || null, technician: plan.technicianUserId ? user.get(plan.technicianUserId) || null : null }));
}

export async function list() { return planRows(); }

export async function candidates() {
  const [customers, odps, plans] = await Promise.all([
    db.customer.findMany({ where: { deletedAt: null, status: { in: ['PROSPECT', 'PLANNED'] } }, select: { id: true, code: true, name: true, address: true, latitude: true, longitude: true, status: true }, orderBy: { createdAt: 'desc' } }),
    db.networkNode.findMany({ where: { type: 'ODP', status: { in: ['ONLINE', 'UNKNOWN'] } }, select: { id: true, code: true, name: true, address: true, latitude: true, longitude: true, capacityPorts: true, odcId: true, odc: { select: { id: true, code: true, name: true, capacityPorts: true, status: true } } }, orderBy: { name: 'asc' } }),
    db.installationPlan.findMany({ select: { odpId: true, ticketId: true } }),
  ]);
  const tickets = await db.ticket.findMany({ where: { id: { in: plans.map(plan => plan.ticketId) } }, select: { id: true, status: true } });
  const states = new Map(tickets.map(ticket => [ticket.id, ticket.status]));
  const reserved = new Map<string, number>();
  plans.filter(plan => openStatuses.has(states.get(plan.ticketId) || '')).forEach(plan => reserved.set(plan.odpId, (reserved.get(plan.odpId) || 0) + 1));
  return { customers, odps: odps.map(odp => ({ ...odp, reservedPorts: reserved.get(odp.id) || 0, availablePorts: Math.max(0, odp.capacityPorts - (reserved.get(odp.id) || 0)) })) };
}

export async function create(input: { customerId: string; odpId: string; technicianUserId?: string; scheduledAt?: string; notes?: string }, meta: any) {
  const [customer, odp, technician] = await Promise.all([
    db.customer.findFirst({ where: { id: input.customerId, deletedAt: null, status: { in: ['PROSPECT', 'PLANNED'] } } }),
    db.networkNode.findFirst({ where: { id: input.odpId, type: 'ODP', status: { in: ['ONLINE', 'UNKNOWN'] } } }),
    input.technicianUserId ? db.user.findFirst({ where: { id: input.technicianUserId, status: 'ACTIVE', employee: { is: { status: 'ACTIVE' } } } }) : null,
  ]);
  if (!customer) throw notFound('Eligible customer not found');
  if (!odp) throw new AppError(400, 'Select an available ODP that is not offline or under maintenance');
  if (!odp.capacityPorts) throw new AppError(400, 'Set the ODP port capacity before planning an installation');
  if (input.technicianUserId && !technician) throw new AppError(400, 'Selected technician is not active');
  const result = await db.$transaction(async tx => {
    const reservedPlans = await tx.installationPlan.findMany({ where: { odpId: odp.id }, select: { ticketId: true } });
    const reservedTickets = await tx.ticket.findMany({ where: { id: { in: reservedPlans.map(plan => plan.ticketId) } }, select: { status: true } });
    if (reservedTickets.filter(ticket => openStatuses.has(ticket.status)).length >= odp.capacityPorts) throw new AppError(409, 'Selected ODP has no available ports');
    const ticket = await tx.ticket.create({ data: { number: ticketNumber(), customerId: customer.id, category: 'INSTALASI', subject: `Installation planning — ${odp.code || odp.name}`, description: `Installation plan for ODP ${odp.code || odp.name}.${input.notes ? ` ${input.notes}` : ''}`, priority: 'MEDIUM', status: input.technicianUserId ? 'ASSIGNED' : 'OPEN', assignments: input.technicianUserId ? { create: { userId: input.technicianUserId } } : undefined } });
    return tx.installationPlan.create({ data: { customerId: customer.id, odpId: odp.id, odcId: odp.odcId, technicianUserId: input.technicianUserId || null, ticketId: ticket.id, scheduledAt: input.scheduledAt ? new Date(input.scheduledAt) : null, notes: input.notes || null } });
  });
  await audit({ ...meta, module: 'installation_planning', action: 'CREATE', recordId: result.id, newValue: { customerId: result.customerId, odpId: result.odpId, technicianUserId: result.technicianUserId, ticketId: result.ticketId } });
  return (await planRows()).find(plan => plan.id === result.id);
}
