import dotenv from 'dotenv';
import { resolve } from 'node:path';
import { z } from 'zod';
// Deployment runs from the workspace root; workspace commands run from
// apps/backend. Load both locations without overriding supplied environment
// variables, so Docker/production configuration remains authoritative.
dotenv.config();
dotenv.config({ path: resolve(process.cwd(), '../../.env') });
const schema = z.object({ NODE_ENV: z.enum(['development','test','production']).default('development'), PORT: z.coerce.number().int().positive().default(3000), DATABASE_URL: z.string().url(), APP_URL: z.string().url().default('http://localhost:5173'), JWT_SECRET: z.string().min(32), JWT_REFRESH_SECRET: z.string().min(32), INTEGRATION_ENCRYPTION_KEY:z.string().min(32).optional(), ACCESS_TOKEN_TTL: z.string().default('15m'), REFRESH_TOKEN_TTL: z.string().default('7d'), COOKIE_SECURE: z.enum(['true','false']).default('false').transform(v => v === 'true'), COOKIE_DOMAIN: z.string().optional(), REDIS_URL: z.string().url().optional(), NETWORK_AUTOMATION_ENABLED:z.enum(['true','false']).default('false').transform(v=>v==='true'), NETWORK_AUTOMATION_INTERVAL_MS:z.coerce.number().int().min(60_000).default(300_000), NETWORK_AUTOMATION_GRACE_DAYS:z.coerce.number().int().min(0).default(3) });
export const env = schema.parse(process.env);
