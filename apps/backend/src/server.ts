import fs from 'node:fs';

import { app } from './app.js';
import { env } from './config/env.js';

fs.mkdirSync('uploads/ticket-documents', { recursive: true });

app.listen(env.PORT, () => console.log(`API listening on :${env.PORT}`));
