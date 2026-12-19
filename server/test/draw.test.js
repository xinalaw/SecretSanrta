import { test } from 'node:test';
import assert from 'node:assert/strict';
import { draw, DrawError } from '../src/draw.js';

function check(ids, exclusions, result) {
  assert.equal(result.size, ids.length, 'у каждого есть получатель');
  assert.equal(new Set(result.values()).size, ids.length, 'каждый получает ровно один подарок');
  for (const [giver, receiver] of result) {
    assert.notEqual(giver, receiver, 'никто не дарит себе');
    for (const [a, b] of exclusions) {
      assert.ok(
        !((giver === a && receiver === b) || (giver === b && receiver === a)),
        `исключение ${a}–${b} нарушено`
      );
    }
  }
}

test('базовая жеребьёвка корректна на 1000 случайных запусках', () => {
  const ids = [1, 2, 3, 4, 5, 6, 7];
  for (let i = 0; i < 1000; i++) check(ids, [], draw(ids));
});

test('без исключений получается один цикл без взаимных пар', () => {
  const ids = Array.from({ length: 10 }, (_, i) => i + 1);
  const result = draw(ids);
  let cur = ids[0];
  const seen = new Set();
  do {
    seen.add(cur);
    cur = result.get(cur);
  } while (cur !== ids[0]);
  assert.equal(seen.size, ids.length);
});

test('исключения соблюдаются', () => {
  const ids = [1, 2, 3, 4, 5, 6];
  const exclusions = [[1, 2], [3, 4], [5, 6], [1, 3]];
  for (let i = 0; i < 500; i++) check(ids, exclusions, draw(ids, exclusions));
});

test('меньше трёх участников — ошибка', () => {
  assert.throws(() => draw([1, 2]), DrawError);
});

test('невыполнимые исключения — понятная ошибка', () => {
  // Участнику 1 запрещены все остальные.
  assert.throws(() => draw([1, 2, 3, 4], [[1, 2], [1, 3], [1, 4]]), DrawError);
});

test('когда цикл невозможен, находится другое допустимое распределение', () => {
  // 1,2 запрещены с 3,4 → только пары 1↔2 и 3↔4.
  const ids = [1, 2, 3, 4];
  const exclusions = [[1, 3], [1, 4], [2, 3], [2, 4]];
  const result = draw(ids, exclusions);
  check(ids, exclusions, result);
  assert.equal(result.get(1), 2);
  assert.equal(result.get(3), 4);
});

test('распределение действительно случайное', () => {
  const ids = [1, 2, 3, 4, 5];
  const outcomes = new Set();
  for (let i = 0; i < 300; i++) outcomes.add(draw(ids).get(1));
  assert.equal(outcomes.size, 4, 'участнику 1 может выпасть любой из остальных');
});

test('большая группа считается быстро', () => {
  const ids = Array.from({ length: 100 }, (_, i) => i + 1);
  const exclusions = ids.slice(0, 50).map((id) => [id, id + 50]);
  const t = Date.now();
  check(ids, exclusions, draw(ids, exclusions));
  assert.ok(Date.now() - t < 1000);
});
