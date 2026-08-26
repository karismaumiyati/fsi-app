/** DATABASE_REQUIRED: these endpoint tests must run only with NODE_ENV=test and DATABASE_URL_TEST.
 * Setup will reject any non-test database URL; do not run against development or production. */
import { PrismaClient } from '@prisma/client';
import dotenv from 'dotenv';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { afterAll, describe, it, expect } from 'vitest';

dotenv.config();
dotenv.config({ path: resolve(process.cwd(), '../../.env') });

const databaseUrl=process.env.DATABASE_URL_TEST;
const databaseName=databaseUrl ? new URL(databaseUrl).pathname.replace(/^\//, '') : '';
const requireTestDatabase=()=> {
  expect(process.env.NODE_ENV).toBe('test');
  expect(databaseUrl).toBeTruthy();
  expect(databaseName.toLowerCase()).toContain('test');
};
const db=databaseUrl ? new PrismaClient({datasources:{db:{url:databaseUrl}}}) : null;

afterAll(async()=>{await db?.$disconnect()});

describe.skipIf(!databaseUrl)('DATABASE_REQUIRED API contract suite',()=>{
  it('requires a dedicated test database before exercising auth/customer/package/invoice/payment/finance/dashboard/audit APIs',()=>{requireTestDatabase()});

  it('connects to real MySQL through Prisma and verifies write-read persistence',async()=>{
    requireTestDatabase();
    expect(db).toBeTruthy();
    await db!.$queryRaw`SELECT 1`;
    const key=`integration:mysql:persistence:${randomUUID()}`;
    await db!.systemSetting.create({data:{key,value:{verified:true}}});
    const saved=await db!.systemSetting.findUnique({where:{key}});
    expect(saved?.value).toEqual({verified:true});
    await db!.systemSetting.delete({where:{key}});
    await expect(db!.systemSetting.findUnique({where:{key}})).resolves.toBeNull();
  });
});
