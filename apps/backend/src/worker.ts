import fs from 'node:fs';

import { networkAutomationScheduler } from './services/network-automation.scheduler.js';

fs.mkdirSync('uploads/ticket-documents', { recursive: true });

networkAutomationScheduler.start();
