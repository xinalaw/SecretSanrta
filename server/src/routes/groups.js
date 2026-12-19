import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { query } from '../db.js';
import { refreshGroup } from '../realtime.js';
import { publicGroup } from '../serializers.js';
import { asyncHandler, HttpError, isUniqueViolation, newToken } from '../utils.js';
import { groupCreateSchema, joinSchema, parse } from '../validation.js';

export const MAX_PARTICIPANTS = 100;

const router = Router();

const createLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 30,
  message: { error: 'Слишком много групп за час, попробуйте позже' },
});

/** Создать группу. Возвращает публичный id и секрет организатора. */
router.post(
  '/',
  createLimiter,
  asyncHandler(async (req, res) => {
    const data = parse(groupCreateSchema, req.body);
    const id = newToken(6);
    const adminToken = newToken();
    await query(
      `INSERT INTO groups (id, admin_token, name, description, budget, exchange_date)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [id, adminToken, data.name, data.description, data.budget, data.exchangeDate]
    );
    res.status(201).json({ id, adminToken });
  })
);

/** Публичная информация о группе — для страницы приглашения. */
router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const { rows } = await query('SELECT * FROM groups WHERE id = $1', [req.params.id]);
    if (!rows[0]) throw new HttpError(404, 'Группа не найдена');
    const members = await query(
      'SELECT name FROM participants WHERE group_id = $1 ORDER BY created_at',
      [req.params.id]
    );
    res.json({ ...publicGroup(rows[0]), members: members.rows.map((m) => m.name) });
  })
);

/** Вступить в группу по ссылке-приглашению. */
router.post(
  '/:id/join',
  asyncHandler(async (req, res) => {
    const data = parse(joinSchema, req.body);
    const { rows } = await query('SELECT id, status FROM groups WHERE id = $1', [req.params.id]);
    const group = rows[0];
    if (!group) throw new HttpError(404, 'Группа не найдена');
    if (group.status !== 'open') throw new HttpError(409, 'Жеребьёвка уже прошла — вступить нельзя');

    const count = await query('SELECT count(*)::int AS n FROM participants WHERE group_id = $1', [group.id]);
    if (count.rows[0].n >= MAX_PARTICIPANTS) {
      throw new HttpError(409, `В группе уже ${MAX_PARTICIPANTS} участников`);
    }

    const token = newToken();
    try {
      await query(
        `INSERT INTO participants (group_id, token, name, wishlist, dislikes)
         VALUES ($1, $2, $3, $4, $5)`,
        [group.id, token, data.name, data.wishlist, data.dislikes]
      );
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new HttpError(409, 'Участник с таким именем уже есть — добавьте фамилию или эмодзи');
      }
      throw err;
    }
    refreshGroup(group.id);
    res.status(201).json({ token });
  })
);

export default router;
