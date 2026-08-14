import { describe, expect, it, vi } from 'vitest';
import { checkPermission } from './auth.js';

describe('report RBAC', () => {
  it('rejects a user without report permission and accepts a permitted operator', () => {
    const denied = vi.fn();
    checkPermission('report.view')({ auth: { permissions: ['customer.view'] } } as any, {} as any, denied);
    expect(denied.mock.calls[0][0]).toMatchObject({ status: 403 });

    const allowed = vi.fn();
    checkPermission('report.export')({ auth: { permissions: ['report.view', 'report.export'] } } as any, {} as any, allowed);
    expect(allowed).toHaveBeenCalledWith();
  });
});
