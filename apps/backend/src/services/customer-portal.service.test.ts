import { afterEach, describe, expect, it, vi } from 'vitest';
import { db } from '../repositories/base.repository.js';
import { get, list } from './customer-portal.service.js';

describe('customer portal isolation and pagination', () => {
  afterEach(() => vi.restoreAllMocks());
  const query = { page: 2, limit: 20, sortBy: 'updatedAt', sortOrder: 'desc' as const };
  it('scopes every ticket list query to the authenticated customer and uses database pagination', async () => {
    vi.spyOn(db.user, 'findUnique').mockResolvedValue({ customerId: 'customer-a', status: 'ACTIVE' } as any);
    const findMany = vi.spyOn(db.ticket, 'findMany').mockResolvedValue([] as any);
    vi.spyOn(db.ticket, 'count').mockResolvedValue(35);
    const result = await list('user-a', query);
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ customerId: 'customer-a' }), skip: 20, take: 20 }));
    expect(result.meta).toMatchObject({ page: 2, limit: 20, total: 35, totalPages: 2 });
  });
  it('does not load another customer ticket even when its id is guessed', async () => {
    vi.spyOn(db.user, 'findUnique').mockResolvedValue({ customerId: 'customer-a', status: 'ACTIVE' } as any);
    const findFirst = vi.spyOn(db.ticket, 'findFirst').mockResolvedValue(null);
    await expect(get('user-a', 'ticket-b')).rejects.toThrow('Ticket not found');
    expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'ticket-b', customerId: 'customer-a' } }));
  });
  it('rejects an authenticated account that is not linked to a customer', async () => {
    vi.spyOn(db.user, 'findUnique').mockResolvedValue({ customerId: null, status: 'ACTIVE' } as any);
    await expect(list('employee-user', { ...query, page: 1 })).rejects.toThrow('Customer portal access');
  });
});
