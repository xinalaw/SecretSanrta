import http from 'node:http';
import { createApp } from './app.js';
import { migrate, pool } from './db.js';
import { initRealtime } from './realtime.js';

const PORT = Number(process.env.PORT) || 3000;

await migrate();

const server = http.createServer(createApp());
initRealtime(server);

server.listen(PORT, () => {
  console.log(`🎅 Secret Santa запущен на http://localhost:${PORT}`);
});

const shutdown = () => {
  server.close(() => pool.end().then(() => process.exit(0)));
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
