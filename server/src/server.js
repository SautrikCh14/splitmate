import { startRecurringScheduler } from './jobs/recurringScheduler.js';
import app from './app.js';
import { env } from './config/env.js';
import { prisma } from './config/db.js';
import { createShutdown } from './utils/shutdown.js';

const server = app.listen(env.PORT, () => {
  console.log(`SplitMate API running on http://localhost:${env.PORT}`);
  startRecurringScheduler();
});

const shutdown = createShutdown({ server, disconnect: () => prisma.$disconnect() });

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (reason) => {
  console.error('Unhandled promise rejection:', reason instanceof Error ? reason.message : reason);
});