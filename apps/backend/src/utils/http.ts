import type { Response } from 'express';
export const ok = (res: Response, data: unknown, message = 'OK', meta?: unknown) => res.json({ success: true, data, message, ...(meta ? { meta } : {}), requestId: res.req.requestId, timestamp: new Date().toISOString() });
export const created = (res: Response, data: unknown, message = 'Created') => res.status(201).json({ success: true, data, message, requestId: res.req.requestId, timestamp: new Date().toISOString() });
