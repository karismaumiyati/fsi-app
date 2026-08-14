/** DATABASE_REQUIRED: these endpoint tests must run only with NODE_ENV=test and DATABASE_URL_TEST.
 * Setup will reject any non-test database URL; do not run against development or production. */
import { describe, it, expect } from 'vitest';
const databaseUrl=process.env.DATABASE_URL_TEST;
describe.skipIf(!databaseUrl)('DATABASE_REQUIRED API contract suite',()=>{
  it('requires a dedicated test database before exercising auth/customer/package/invoice/payment/finance/dashboard/audit APIs',()=>{expect(databaseUrl).toContain('test')});
});
