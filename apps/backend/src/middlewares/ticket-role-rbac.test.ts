import { describe, expect, it, vi } from 'vitest';
import { authorize } from './auth.js';

describe('ticket administrative role boundary', () => {
  it('rejects a field worker from administrative ticket endpoints', () => {
    const next = vi.fn();
    authorize('SUPER_ADMIN', 'ADMIN', 'OPERATOR')({ auth: { roles: ['TEKNISI'] } } as any, {} as any, next);
    expect(next.mock.calls[0][0]).toMatchObject({ status: 403 });
  });
  it('allows an operator to use administrative ticket endpoints', () => {
    const next = vi.fn();
    authorize('SUPER_ADMIN', 'ADMIN', 'OPERATOR')({ auth: { roles: ['OPERATOR'] } } as any, {} as any, next);
    expect(next).toHaveBeenCalledWith();
  });
});
