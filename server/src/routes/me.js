import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { query } from '../db.js';
import { refreshGroup, toParticipant } from '../realtime.js';
import { giftProgress, message, publicGroup } from '../serializers.js';
import { asyncHandler, HttpError } from '../utils.js';
import { mePatchSchema, messageSchema, parse, threadSchema } from '../validation.js';

/**
 * Личный кабинет участника. Доступ — по секретному токену из личной ссылки.
 * Участник видит только своего подопечного и переписку в своих двух чатах:
 *   «receiver» — я пишу подопечному как Тайный Санта (он не знает, кто я);
 *   «santa»    — мне пишет мой Тайный Санта (я не знаю, кто он).
 */
const router = Router({ mergeParams: true });

router.use(
  asyncHandler(async (req, res, next) => {
    const { rows } = await query(
      `SELECT p.*, g.status AS group_status
       FROM participants p JOIN groups g ON g.id = p.group_id
       WHERE p.token = $1`,
      [req.params.token]
    );
    if (!rows[0]) throw new HttpError(404, 'Личная ссылка недействительна');
    req.me = rows[0];
    next();
  })
);

/** Найти пару (Санта, подопечный) для выбранного чата. */
async function resolveThread(me, thread) {
  if (me.group_status !== 'drawn') throw new HttpError(409, 'Чат откроется после жеребьёвки');
  if (thread === 'receiver') {
    if (!me.receiver_id) throw new HttpError(409, 'Подопечный не назначен');
    return { santaId: me.id, receiverId: me.receiver_id, myRole: 'santa', otherId: me.receiver_id };
  }
  const { rows } = await query('SELECT id FROM participants WHERE receiver_id = $1', [me.id]);
  if (!rows[0]) throw new HttpError(409, 'Тайный Санта не назначен');
  return { santaId: rows[0].id, receiverId: me.id, myRole: 'receiver', otherId: rows[0].id };
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { me } = req;
    const [{ rows: groupRows }, { rows: members }] = await Promise.all([
      query('SELECT * FROM groups WHERE id = $1', [me.group_id]),
      query('SELECT name, gift_status FROM participants WHERE group_id = $1 ORDER BY created_at', [me.group_id]),
    ]);

    let receiver = null;
    if (me.receiver_id) {
      const { rows } = await query('SELECT name, wishlist, dislikes FROM participants WHERE id = $1', [
        me.receiver_id,
      ]);
      receiver = rows[0] ?? null;
    }

    res.json({
      me: {
        name: me.name,
        wishlist: me.wishlist,
        dislikes: me.dislikes,
        giftStatus: me.gift_status,
        revealed: me.revealed,
      },
      group: publicGroup(groupRows[0]),
      members: members.map((m) => m.name),
      progress: giftProgress(members),
      receiver,
    });
  })
);

router.patch(
  '/',
  asyncHandler(async (req, res) => {
    const data = parse(mePatchSchema, req.body);
    if (data.giftStatus && req.me.group_status !== 'drawn') {
      throw new HttpError(409, 'Статус подарка можно менять после жеребьёвки');
    }
    const columns = { wishlist: 'wishlist', dislikes: 'dislikes', giftStatus: 'gift_status', revealed: 'revealed' };
    const sets = [];
    const values = [];
    for (const [key, column] of Object.entries(columns)) {
      if (data[key] !== undefined) {
        values.push(data[key]);
        sets.push(`${column} = $${values.length}`);
      }
    }
    if (sets.length) {
      values.push(req.me.id);
      await query(`UPDATE participants SET ${sets.join(', ')} WHERE id = $${values.length}`, values);
      refreshGroup(req.me.group_id);
    }
    res.json({ ok: true });
  })
);

router.get(
  '/messages',
  asyncHandler(async (req, res) => {
    const thread = parse(threadSchema, req.query.thread);
    const t = await resolveThread(req.me, thread);
    const { rows } = await query(
      `SELECT id, sender, body, created_at FROM messages
       WHERE santa_id = $1 AND receiver_id = $2 ORDER BY id LIMIT 500`,
      [t.santaId, t.receiverId]
    );
    res.json(rows.map((m) => message(m, t.myRole)));
  })
);

const messageLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  message: { error: 'Слишком много сообщений, подождите минуту' },
});

router.post(
  '/messages',
  messageLimiter,
  asyncHandler(async (req, res) => {
    const { thread, body } = parse(messageSchema, req.body);
    const t = await resolveThread(req.me, thread);
    const sender = t.myRole;
    const { rows } = await query(
      `INSERT INTO messages (group_id, santa_id, receiver_id, sender, body)
       VALUES ($1, $2, $3, $4, $5) RETURNING id, sender, body, created_at`,
      [req.me.group_id, t.santaId, t.receiverId, sender, body]
    );
    const saved = rows[0];
    // Каждой стороне — своё «представление» сообщения и свой чат.
    toParticipant(t.santaId, 'message', { thread: 'receiver', message: message(saved, 'santa') });
    toParticipant(t.receiverId, 'message', { thread: 'santa', message: message(saved, 'receiver') });
    res.status(201).json(message(saved, sender));
  })
);

export default router;
