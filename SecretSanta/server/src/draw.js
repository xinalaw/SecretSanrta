/**
 * Алгоритм жеребьёвки.
 *
 * Задача: каждому участнику назначить ровно одного получателя так, чтобы
 *   1) никто не дарил сам себе;
 *   2) каждый получал ровно один подарок;
 *   3) соблюдались исключения (пары, которым нельзя выпадать друг другу).
 *
 * Сначала пытаемся найти один большой цикл (A → B → C → … → A): так не бывает
 * «взаимных» пар, когда двое дарят друг другу, и обмен выглядит как цепочка.
 * Это поиск гамильтонова цикла — рандомизированный перебор с возвратом.
 * Если исключений так много, что цикла нет, ищем любое допустимое
 * распределение (перестановку без неподвижных точек).
 */

export class DrawError extends Error {}

const STEP_LIMIT = 200_000;

function shuffle(arr, rng) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function buildForbidden(ids, exclusions) {
  const forbidden = new Map(ids.map((id) => [id, new Set([id])]));
  for (const [a, b] of exclusions) {
    forbidden.get(a)?.add(b);
    forbidden.get(b)?.add(a);
  }
  return forbidden;
}

function findCycle(ids, forbidden, rng) {
  const order = shuffle(ids, rng);
  const start = order[0];
  const path = [start];
  const used = new Set([start]);
  let steps = 0;

  const dfs = () => {
    if (++steps > STEP_LIMIT) return false;
    const last = path[path.length - 1];
    if (path.length === ids.length) return !forbidden.get(last).has(start);
    for (const next of shuffle(order, rng)) {
      if (used.has(next) || forbidden.get(last).has(next)) continue;
      used.add(next);
      path.push(next);
      if (dfs()) return true;
      path.pop();
      used.delete(next);
    }
    return false;
  };

  if (!dfs()) return null;
  const result = new Map();
  path.forEach((giver, i) => result.set(giver, path[(i + 1) % path.length]));
  return result;
}

function findAnyAssignment(ids, forbidden, rng) {
  const givers = shuffle(ids, rng);
  const taken = new Set();
  const result = new Map();
  let steps = 0;

  const dfs = (i) => {
    if (++steps > STEP_LIMIT) return false;
    if (i === givers.length) return true;
    const giver = givers[i];
    for (const receiver of shuffle(ids, rng)) {
      if (taken.has(receiver) || forbidden.get(giver).has(receiver)) continue;
      taken.add(receiver);
      result.set(giver, receiver);
      if (dfs(i + 1)) return true;
      taken.delete(receiver);
      result.delete(giver);
    }
    return false;
  };

  return dfs(0) ? result : null;
}

/**
 * @param {number[]} ids        id участников
 * @param {Array<[number, number]>} exclusions  запрещённые пары
 * @param {() => number} [rng]  генератор случайных чисел (для тестов)
 * @returns {Map<number, number>} даритель → получатель
 */
export function draw(ids, exclusions = [], rng = Math.random) {
  if (new Set(ids).size !== ids.length) throw new DrawError('Повторяющиеся участники');
  if (ids.length < 3) throw new DrawError('Для жеребьёвки нужно минимум 3 участника');

  const forbidden = buildForbidden(ids, exclusions);
  const result = findCycle(ids, forbidden, rng) ?? findAnyAssignment(ids, forbidden, rng);
  if (!result) {
    throw new DrawError(
      'С такими исключениями распределить подарки невозможно. Уберите часть исключений.'
    );
  }
  return result;
}
