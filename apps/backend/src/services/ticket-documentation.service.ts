import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { db } from '../repositories/base.repository.js';
import { AppError, notFound } from '../utils/errors.js';
import { audit } from './audit.service.js';

const root = join(process.cwd(), 'uploads', 'ticket-documents');
const allowed = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);
const maxBytes = 5 * 1024 * 1024;
const safeName = (name: string) => basename(name).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 180) || 'document';
const visible = (row: any) => ({ id: row.id, fileName: row.fileName, mimeType: row.mimeType, sizeBytes: row.sizeBytes, createdAt: row.createdAt, uploader: row.uploader?.employee ? { id: row.uploader.employee.id, name: row.uploader.employee.name } : { id: row.uploaderId } });

export async function list(ticketId: string) { const ticket = await db.ticket.findUnique({ where: { id: ticketId }, select: { id: true } }); if (!ticket) throw notFound('Ticket not found'); return db.ticketDocument.findMany({ where: { ticketId }, orderBy: { createdAt: 'desc' }, include: { uploader: { select: { employee: { select: { id: true, name: true } } } } } }).then(rows => rows.map(visible)); }
export async function upload(ticketId: string, uploaderId: string, input: { fileName: string; mimeType: string; contentBase64: string }, meta: any) {
  if (!allowed.has(input.mimeType)) throw new AppError(400, 'Only JPEG, PNG, WEBP, and PDF documentation is allowed');
  const bytes = Buffer.from(input.contentBase64, 'base64');
  if (!bytes.length || bytes.length > maxBytes) throw new AppError(400, 'Documentation file must be between 1 byte and 5 MB');
  const ticket = await db.ticket.findUnique({ where: { id: ticketId }, select: { id: true, customerId: true } }); if (!ticket) throw notFound('Ticket not found');
  const key = `${ticketId}/${randomUUID()}-${safeName(input.fileName)}`; await mkdir(join(root, ticketId), { recursive: true }); await writeFile(join(root, key), bytes, { flag: 'wx' });
  const row = await db.ticketDocument.create({ data: { ticketId, uploaderId, fileName: safeName(input.fileName), mimeType: input.mimeType, storageKey: key, sizeBytes: bytes.length }, include: { uploader: { select: { employee: { select: { id: true, name: true } } } } } });
  await audit({ ...meta, module: 'ticket', action: 'DOCUMENT_UPLOAD', recordId: ticketId, newValue: { documentId: row.id, fileName: row.fileName, mimeType: row.mimeType, sizeBytes: row.sizeBytes, customerId: ticket.customerId } }); return visible(row);
}
export async function file(ticketId: string, documentId: string) { const row = await db.ticketDocument.findFirst({ where: { id: documentId, ticketId } }); if (!row) throw notFound('Documentation not found'); return { row, bytes: await readFile(join(root, row.storageKey)) }; }
