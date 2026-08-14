import { db } from '../repositories/base.repository.js';
import { AppError } from '../utils/errors.js';

export type ReportQuery = {
  from?: string;
  to?: string;
  customerStatus?: string;
  packageId?: string;
  billingStatus?: string;
};

export function reportRange(query: ReportQuery) {
  const from = query.from ? new Date(query.from) : undefined;
  const to = query.to ? new Date(query.to) : undefined;
  if ((from && Number.isNaN(from.getTime())) || (to && Number.isNaN(to.getTime()))) {
    throw new AppError(400, 'Invalid report date range');
  }
  if (from && to && from > to) throw new AppError(400, 'Report start date must not be after end date');
  return { from, to };
}

function customerWhere(query: ReportQuery, from?: Date, to?: Date): any {
  const createdAt = from || to ? { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } : undefined;
  return {
    deletedAt: null,
    ...(query.customerStatus ? { status: query.customerStatus } : {}),
    ...(createdAt ? { createdAt } : {}),
    ...(query.packageId ? { subscriptions: { some: { packageId: query.packageId, isActive: true } } } : {}),
    ...(query.billingStatus ? { invoices: { some: { status: query.billingStatus } } } : {}),
  };
}

export function customerCsv(rows: Array<any>) {
  const quote = (value: unknown) => `"${String(value ?? '').replaceAll('"', '""')}"`;
  const header = ['Customer Code', 'Customer Name', 'Phone', 'Status', 'Package', 'Billing Status', 'Latest Invoice', 'Due Date', 'Latest Payment'];
  return [header.map(quote).join(','), ...rows.map((row) => [
    row.customer.code, row.customer.name, row.customer.phone, row.customer.status,
    row.package?.name ?? '', row.billing?.status ?? '', row.billing?.latestInvoice?.number ?? '',
    row.billing?.latestInvoice?.dueDate ?? '', row.billing?.latestPayment?.paidAt ?? '',
  ].map(quote).join(','))].join('\r\n');
}

export async function customersForExport(query: ReportQuery) {
  const { from, to } = reportRange(query);
  const customers: Array<any> = await db.customer.findMany({
    where: customerWhere(query, from, to),
    orderBy: { code: 'asc' },
    select: {
      code: true, name: true, phone: true, status: true,
      subscriptions: { where: { isActive: true }, orderBy: { startedAt: 'desc' }, take: 1, select: { package: { select: { name: true } } } },
      invoices: {
        where: query.billingStatus ? { status: query.billingStatus as never } : undefined,
        orderBy: { dueDate: 'desc' }, take: 1,
        select: { number: true, dueDate: true, status: true, payments: { where: { status: 'VERIFIED' }, orderBy: { paidAt: 'desc' }, take: 1, select: { paidAt: true } } },
      },
    },
  } as any);
  return customers.map((customer) => {
    const invoice = customer.invoices[0];
    return {
      customer: { code: customer.code, name: customer.name, phone: customer.phone, status: customer.status },
      package: customer.subscriptions[0]?.package ?? null,
      billing: invoice ? { status: invoice.status, latestInvoice: { number: invoice.number, dueDate: invoice.dueDate?.toISOString() }, latestPayment: invoice.payments[0] ? { paidAt: invoice.payments[0].paidAt?.toISOString() } : null } : null,
    };
  });
}

export async function operational(query: ReportQuery) {
  const { from, to } = reportRange(query);
  const where = customerWhere(query, from, to);
  const customerScope = customerWhere({ ...query, billingStatus: undefined }, from, to);
  const dateRange = from || to ? { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } : undefined;
  const [total, byStatus, byPackage, invoices, payments]: [number, Array<any>, Array<any>, Array<any>, any] = await Promise.all([
    db.customer.count({ where }),
    db.customer.groupBy({ by: ['status'], where, _count: { _all: true } }),
    db.customerPackage.groupBy({ by: ['packageId'], where: { isActive: true, customer: where }, _count: { _all: true } }),
    db.invoice.groupBy({ by: ['status'], where: { ...(dateRange ? { createdAt: dateRange } : {}), ...(query.billingStatus ? { status: query.billingStatus } : {}), customer: customerScope } as any, _count: { _all: true }, _sum: { total: true } }),
    db.payment.aggregate({ where: { status: 'VERIFIED', ...(dateRange ? { paidAt: dateRange } : {}), invoice: { ...(query.billingStatus ? { status: query.billingStatus } : {}), customer: customerScope } } as any, _sum: { amount: true }, _count: { _all: true } }),
  ]) as any;
  const packages = await db.package.findMany({ where: { id: { in: byPackage.map((item) => item.packageId) } }, select: { id: true, name: true } });
  const packageNames = new Map(packages.map((item) => [item.id, item.name]));
  return {
    customers: { total, byStatus: Object.fromEntries(byStatus.map((item) => [item.status, item._count._all])), byPackage: byPackage.map((item) => ({ id: item.packageId, name: packageNames.get(item.packageId) ?? 'Unknown package', count: item._count._all })) },
    billing: { invoices: invoices.map((item) => ({ status: item.status, count: item._count._all, total: item._sum.total })), payments: { count: payments._count._all, total: payments._sum.amount } },
    filters: { from: from?.toISOString() ?? null, to: to?.toISOString() ?? null, customerStatus: query.customerStatus ?? null, packageId: query.packageId ?? null, billingStatus: query.billingStatus ?? null },
  };
}
