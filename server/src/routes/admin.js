import { Router } from 'express';
import { query, transaction } from '../db.js';
import { draw, DrawError } from '../draw.js';
import { refreshGroup } from '../realtime.js';
import { giftProgress, publicGroup } from '../serializers.js';
import { asyncHandler, HttpError, isUniqueViolation } from '../utils.js';
import { exclusionSchema, groupUpdateSchema, parse } from '../validation.js';

/**
 * Панель организатора. Доступ — по секретному adminToken из ссылки.
 * Важно: организатор видит участников и их статусы, но НЕ видит,
 * кто кому дарит, — иначе игра теряет смысл.
 */
const router = Router({ mergeParams: true });

router.use(
  asyncHandler(async (req, res, next) => {
    const { rows } = await query('SELECT * FROM groups WHERE admin_token = $1', [req.params.adminToken]);
    if (!rows[0]) throw new HttpError(404, 'Ссылка организатора недействительна');
    req.group = rows[0];
    next();
  })
);

const requireOpen = (req) => {
  if (req.group.status !== 'open') {
    throw new HttpError(409, 'После жеребьёвки состав менять нельзя. Сначала сбросьте её.');
  }
};

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { rows: participants } = await query(
      `SELECT id, name, wishlist <> '' AS has_wishlist, gift_status, revealed, created_at
       FROM participants WHERE group_id = $1 ORDER BY created_at`,
      [req.group.id]
    );
    const { rows: exclusions } = await query(
      'SELECT id, a_id, b_id FROM exclusions WHERE group_id = $1 ORDER BY id',
      [req.group.id]
    );
    res.json({
      group: publicGroup(req.group),
      participants: participants.map((p) => ({
        id: p.id,
        name: p.name,
        hasWishlist: p.has_wishlist,
        giftStatus: p.gift_status,
        revealed: p.revealed,
        joinedAt: p.created_at,
      })),
      exclusions: exclusions.map((e) => ({ id: e.id, aId: e.a_id, bId: e.b_id })),
      progress: giftProgress(participants),
    });
  })
);

router.patch(
  '/',
  asyncHandler(async (req, res) => {
    const data = parse(groupUpdateSchema, req.body);
    const fields = { name: 'name', description: 'description', budget: 'budget', exchangeDate: 'exchange_date' };
    const sets = [];
    const values = [];
    for (const [key, column] of Object.entries(fields)) {
      if (key in data && req.body && key in req.body) {
        values.push(data[key]);
        sets.push(`${column} = $${values.length}`);
      }
    }
    if (sets.length) {
      values.push(req.group.id);
      await query(`UPDATE groups SET ${sets.join(', ')} WHERE id = $${values.length}`, values);
      refreshGroup(req.group.id);
    }
    res.json({ ok: true });
  })
);

router.delete(
  '/',
  asyncHandler(async (req, res) => {
    await query('DELETE FROM groups WHERE id = $1', [req.group.id]);
    res.json({ ok: true });
  })
);

router.delete(
  '/participants/:pid',
  asyncHandler(async (req, res) => {
    requireOpen(req);
    const { rowCount } = await query('DELETE FROM participants WHERE id = $1 AND group_id = $2', [
      Number(req.params.pid) || 0,
      req.group.id,
    ]);
    if (!rowCount) throw new HttpError(404, 'Участник не найден');
    refreshGroup(req.group.id);
    res.json({ ok: true });
  })
);

router.post(
  '/exclusions',
  asyncHandler(async (req, res) => {
    requireOpen(req);
    const { aId, bId } = parse(exclusionSchema, req.body);
    if (aId === bId) throw new HttpError(400, 'Выберите двух разных участников');
    const { rows } = await query(
      'SELECT count(*)::int AS n FROM participants WHERE group_id = $1 AND id = ANY($2::int[])',
      [req.group.id, [aId, bId]]
    );
    if (rows[0].n !== 2) throw new HttpError(404, 'Участник не найден');
    try {
      const ins = await query(
        'INSERT INTO exclusions (group_id, a_id, b_id) VALUES ($1, $2, $3) RETURNING id',
        [req.group.id, aId, bId]
      );
      res.status(201).json({ id: ins.rows[0].id });
    } catch (err) {
      if (isUniqueViolation(err)) throw new HttpError(409, 'Такое исключение уже есть');
      throw err;
    }
  })
);

router.delete(
  '/exclusions/:eid',
  asyncHandler(async (req, res) => {
    requireOpen(req);
    await query('DELETE FROM exclusions WHERE id = $1 AND group_id = $2', [
      Number(req.params.eid) || 0,
      req.group.id,
    ]);
    res.json({ ok: true });
  })
);

/** Жеребьёвка. Выполняется в транзакции с блокировкой группы. */
router.post(
  '/draw',
  asyncHandler(async (req, res) => {
    await transaction(async (db) => {
      const { rows } = await db.query('SELECT status FROM groups WHERE id = $1 FOR UPDATE', [req.group.id]);
      if (rows[0].status !== 'open') throw new HttpError(409, 'Жеребьёвка уже проведена');

      const { rows: people } = await db.query('SELECT id FROM participants WHERE group_id = $1', [req.group.id]);
      const { rows: excl } = await db.query('SELECT a_id, b_id FROM exclusions WHERE group_id = $1', [req.group.id]);

      let assignment;
      try {
        assignment = draw(
          people.map((p) => p.id),
          excl.map((e) => [e.a_id, e.b_id])
        );
      } catch (err) {
        if (err instanceof DrawError) throw new HttpError(422, err.message);
        throw err;
      }

      const givers = [...assignment.keys()];
      const receivers = givers.map((g) => assignment.get(g));
      await db.query(
        `UPDATE participants p SET receiver_id = a.receiver, revealed = FALSE
         FROM unnest($1::int[], $2::int[]) AS a(giver, receiver)
         WHERE p.id = a.giver`,
        [givers, receivers]
      );
      await db.query(`UPDATE groups SET status = 'drawn', drawn_at = now() WHERE id = $1`, [req.group.id]);
    });
    refreshGroup(req.group.id);
    res.json({ ok: true });
  })
);

/** Сбросить жеребьёвку: пары, переписка и статусы подарков удаляются. */
router.post(
  '/reset',
  asyncHandler(async (req, res) => {
    await transaction(async (db) => {
      await db.query('DELETE FROM messages WHERE group_id = $1', [req.group.id]);
      await db.query(
        `UPDATE participants SET receiver_id = NULL, revealed = FALSE, gift_status = 'none'
         WHERE group_id = $1`,
        [req.group.id]
      );
      await db.query(`UPDATE groups SET status = 'open', drawn_at = NULL WHERE id = $1`, [req.group.id]);
    });
    refreshGroup(req.group.id);
    res.json({ ok: true });
  })
);

export default router;
