import 'dotenv/config';
import express from 'express';
import { getDb } from './db.ts';
import { seedDatabaseIfEmpty } from './seed.ts';
import { createApiRouter } from './routes.ts';
import { ensureUploadsDir, UPLOADS_DIR } from './cmsUtils.ts';
import { startAutomationScheduler } from './engagementService.ts';

export function createApp(options: { enableScheduler?: boolean } = {}) {
  const app = express();

  // Initialize relational SQLite schema & seed realistic demo catalog if empty
  getDb();
  seedDatabaseIfEmpty();
  ensureUploadsDir();
  if (options.enableScheduler !== false) {
    startAutomationScheduler();
  }

  app.use(express.json({ limit: '12mb' }));
  app.use('/uploads', express.static(UPLOADS_DIR));

  // Mount backend API routes
  app.use('/api', createApiRouter());

  return app;
}
