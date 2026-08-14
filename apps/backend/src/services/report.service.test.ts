import { afterEach, describe, expect, it, vi } from 'vitest';
import { db } from '../repositories/base.repository.js';
import { customerCsv, customersForExport, operational, reportRange } from './report.service.js';

describe('report service', () => {
  afterEach(() => vi.restoreAllMocks());

  it('rejects an invalid date range', () => {
    expect(() => reportRange({ from: '2026-08-02T00:00:00.000Z', to: '2026-08-01T00:00:00.000Z' })).toThrow('Report start date');
    expect(() => reportRange({ from: 'not-a-date' })).toThrow('Invalid report date range');
  });

  it('writes an empty CSV with safe, clear headers', () => {
    const csv = customerCsv([]);
    expect(csv).toContain('"Customer Code"');
    expect(csv).toContain('"Latest Payment"');
    expect(csv).not.toContain('password');
  });

  it('honours export filters and escapes CSV values', async () => {
    const findMany = vi.spyOn(db.customer, 'findMany').mockResolvedValue([{ code: 'CUS-1', name: 'A "quoted" name', phone: '0812', status: 'ACTIVE', subscriptions: [{ package: { name: 'Starter' } }], invoices: [] }] as any);
    const rows = await customersForExport({ customerStatus: 'ACTIVE', packageId: 'clx1234567890123456789012' });
    expect(findMany.mock.calls[0][0]).toMatchObject({ where: { status: 'ACTIVE', subscriptions: { some: { packageId: 'clx1234567890123456789012', isActive: true } } } });
    expect(customerCsv(rows)).toContain('"A ""quoted"" name"');
  });

  it('returns an empty operational summary when no existing records match filters', async () => {
    vi.spyOn(db.customer, 'count').mockResolvedValue(0);
    vi.spyOn(db.customer, 'groupBy').mockResolvedValue([] as any);
    vi.spyOn(db.customerPackage, 'groupBy').mockResolvedValue([] as any);
    vi.spyOn(db.invoice, 'groupBy').mockResolvedValue([] as any);
    vi.spyOn(db.payment, 'aggregate').mockResolvedValue({ _count: { _all: 0 }, _sum: { amount: null } } as any);
    vi.spyOn(db.package, 'findMany').mockResolvedValue([] as any);
    const result = await operational({ customerStatus: 'SUSPENDED' });
    expect(result).toMatchObject({ customers: { total: 0, byStatus: {}, byPackage: [] }, billing: { invoices: [], payments: { count: 0, total: null } } });
  });
});
