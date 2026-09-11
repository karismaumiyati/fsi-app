import fs from 'node:fs';

import { app } from './app.js';
import { env } from './config/env.js';
import { prisma } from './config/prisma.js';

fs.mkdirSync('uploads/ticket-documents', { recursive: true });

const server = app.listen(env.PORT, () => console.log(`API listening on :${env.PORT}`));

const shutdown = (signal: string) => {
  console.log(`${signal} received, shutting down API`);
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
