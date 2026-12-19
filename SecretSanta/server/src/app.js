import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import compression from 'compression';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { query } from './db.js';
import adminRouter from './routes/admin.js';
import groupsRouter from './routes/groups.js';
import meRouter from './routes/me.js';
import { HttpError } from './utils.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientDist = path.resolve(__dirname, '../../client/dist');

export function createApp() {
  const app = express();
  app.set('trust proxy', 1); // за прокси хостинга — для корректного IP в rate limit

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          connectSrc: ["'self'", 'ws:', 'wss:'],
          imgSrc: ["'self'", 'data:'],
        },
      },
    })
  );
  app.use(compression());
  app.use(express.json({ limit: '20kb' }));

  app.use(
    '/api',
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 600,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      message: { error: 'Слишком много запросов, попробуйте чуть позже' },
    })
  );

  app.get('/api/health', async (req, res) => {
    await query('SELECT 1');
    res.json({ ok: true });
  });
  app.use('/api/groups', groupsRouter);
  app.use('/api/admin/:adminToken', adminRouter);
  app.use('/api/me/:token', meRouter);
  app.use('/api', (req, res) => res.status(404).json({ error: 'Не найдено' }));

  // Собранный фронтенд (React) отдаёт этот же сервер.
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist, { maxAge: '1y', index: false }));
    app.get('*', (req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Некорректный JSON' });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Слишком большой запрос' });
    console.error(err);
    res.status(500).json({ error: 'Что-то пошло не так. Попробуйте ещё раз.' });
  });

  return app;
}
