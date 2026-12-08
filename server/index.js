import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createDatabase } from './db/database.js';
import { seedDatabase } from './db/seed.js';
import { attachUser } from './middleware/auth.js';
import { createUploadMiddleware } from './middleware/upload.js';
import { createAuthRouter } from './routes/auth.js';
import { createChatsRouter } from './routes/chats.js';
import { createPostsRouter } from './routes/posts.js';
import { createProfileRouter } from './routes/profile.js';
import { createRequestsRouter } from './routes/requests.js';
import { createSafetyRouter } from './routes/safety.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

export function createApp(options = {}) {
  const db = options.db || createDatabase(options.dbPath);
  const uploadsDir =
    options.uploadsDir || process.env.NEXUS_UPLOADS_DIR || path.join(rootDir, 'uploads');
  const distDir = options.distDir || path.join(rootDir, 'dist');

  fs.mkdirSync(uploadsDir, { recursive: true });
  const uploadMiddleware = createUploadMiddleware(uploadsDir);

  const app = express();
  app.use(express.json({ limit: '2mb' }));
  app.use('/uploads', express.static(uploadsDir));
  app.use('/api', attachUser(db));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.use('/api/auth', createAuthRouter(db));
  app.use('/api', createProfileRouter(db));
  app.use('/api', createPostsRouter(db, uploadMiddleware));
  app.use('/api', createRequestsRouter(db));
  app.use('/api', createChatsRouter(db));
  app.use('/api', createSafetyRouter(db));

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get(/^(?!\/api\/|\/uploads\/).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.use((err, _req, res, _next) => {
    console.error('Server error:', err);
    res.status(err.status || 500).json({ error: err.message || 'Internal server error.' });
  });

  return { app, db };
}

const isMain =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  const port = Number(process.env.PORT) || 3000;
  const { app, db } = createApp();
  seedDatabase(db);
  app.listen(port, () => {
    console.log(`Nexus server running at http://localhost:${port}`);
  });
}
