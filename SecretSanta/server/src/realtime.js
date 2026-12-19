import { Server } from 'socket.io';
import { query } from './db.js';

/**
 * Реалтайм через WebSocket (Socket.IO).
 *
 * Комнаты:
 *   p:<participantId> — личная комната участника (сообщения чата);
 *   g:<groupId>       — все участники группы (жеребьёвка, статусы);
 *   a:<groupId>       — организатор (новые участники, прогресс).
 *
 * Клиент подключается со своим секретным токеном, сервер сам решает,
 * в какие комнаты его пустить. Чужие события клиент получить не может.
 */

let io = null;

export function initRealtime(httpServer) {
  io = new Server(httpServer, { serveClient: false });

  io.use(async (socket, next) => {
    try {
      const { token, adminToken } = socket.handshake.auth ?? {};
      if (typeof token === 'string' && token) {
        const { rows } = await query('SELECT id, group_id FROM participants WHERE token = $1', [token]);
        if (rows[0]) {
          socket.join([`p:${rows[0].id}`, `g:${rows[0].group_id}`]);
          return next();
        }
      }
      if (typeof adminToken === 'string' && adminToken) {
        const { rows } = await query('SELECT id FROM groups WHERE admin_token = $1', [adminToken]);
        if (rows[0]) {
          socket.join(`a:${rows[0].id}`);
          return next();
        }
      }
      next(new Error('unauthorized'));
    } catch (err) {
      next(err);
    }
  });

  return io;
}

export function toParticipant(participantId, event, payload) {
  io?.to(`p:${participantId}`).emit(event, payload);
}

/** Сообщить участникам и организатору группы, что данные изменились. */
export function refreshGroup(groupId) {
  io?.to([`g:${groupId}`, `a:${groupId}`]).emit('refresh');
}
