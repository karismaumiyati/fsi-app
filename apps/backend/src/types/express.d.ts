import type { AuthUser } from '../middlewares/auth.js';
declare global { namespace Express { interface Request { requestId: string; auth?: AuthUser; } } }
export {};
