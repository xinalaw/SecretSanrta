/**
 * Интеграционные тесты API: полный сценарий игры на настоящей базе.
 * Нужен PostgreSQL (DATABASE_URL или локальный santa:santa@localhost/santa).
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import request from 'supertest';
import { io as connect } from 'socket.io-client';
import { createApp } from '../src/app.js';
import { migrate, pool } from '../src/db.js';
import { initRealtime } from '../src/realtime.js';

let server;
let api;
let baseUrl;

before(async () => {
  await migrate();
  server = http.createServer(createApp());
  initRealtime(server);
  await new Promise((r) => server.listen(0, r));
  baseUrl = `http://localhost:${server.address().port}`;
  api = request(baseUrl);
});

after(async () => {
  await new Promise((r) => server.close(r));
  await pool.end();
});

async function createGroupWith(names) {
  const g = await api.post('/api/groups').send({ name: 'Тест', budget: 1500, exchangeDate: '2026-12-28' });
  assert.equal(g.status, 201);
  const tokens = {};
  for (const name of names) {
    const r = await api.post(`/api/groups/${g.body.id}/join`).send({ name, wishlist: `хочу ${name}` });
    assert.equal(r.status, 201, r.body.error);
    tokens[name] = r.body.token;
  }
  return { ...g.body, tokens };
}

test('создание группы валидирует данные', async () => {
  const r = await api.post('/api/groups').send({ name: '   ' });
  assert.equal(r.status, 400);
  assert.match(r.body.error, /Название/);
});

test('полный сценарий: вступление → исключение → жеребьёвка → подопечный', async () => {
  const { id, adminToken, tokens } = await createGroupWith(['Аня', 'Боря', 'Вика', 'Гоша']);

  // Дубликат имени (без учёта регистра) запрещён
  const dup = await api.post(`/api/groups/${id}/join`).send({ name: 'аня' });
  assert.equal(dup.status, 409);

  // Публичная страница не раскрывает токены
  const pub = await api.get(`/api/groups/${id}`);
  assert.deepEqual(pub.body.members, ['Аня', 'Боря', 'Вика', 'Гоша']);
  assert.ok(!JSON.stringify(pub.body).includes(adminToken));

  // Исключение: Аня и Боря не дарят друг другу
  const admin = await api.get(`/api/admin/${adminToken}`);
  const byName = Object.fromEntries(admin.body.participants.map((p) => [p.name, p.id]));
  const ex = await api
    .post(`/api/admin/${adminToken}/exclusions`)
    .send({ aId: byName['Аня'], bId: byName['Боря'] });
  assert.equal(ex.status, 201);
  const exDup = await api
    .post(`/api/admin/${adminToken}/exclusions`)
    .send({ aId: byName['Боря'], bId: byName['Аня'] });
  assert.equal(exDup.status, 409, 'обратная пара — тот же запрет');

  // Жеребьёвка
  assert.equal((await api.post(`/api/admin/${adminToken}/draw`)).status, 200);
  assert.equal((await api.post(`/api/admin/${adminToken}/draw`)).status, 409, 'повторно нельзя');

  // После жеребьёвки вступить нельзя
  const late = await api.post(`/api/groups/${id}/join`).send({ name: 'Дима' });
  assert.equal(late.status, 409);

  // Каждый видит своего подопечного, распределение корректно
  const receivers = {};
  for (const [name, token] of Object.entries(tokens)) {
    const me = await api.get(`/api/me/${token}`);
    assert.equal(me.status, 200);
    assert.ok(me.body.receiver, `${name} получил подопечного`);
    assert.notEqual(me.body.receiver.name, name);
    assert.equal(me.body.receiver.wishlist, `хочу ${me.body.receiver.name}`);
    receivers[name] = me.body.receiver.name;
  }
  assert.equal(new Set(Object.values(receivers)).size, 4);
  assert.notEqual(receivers['Аня'], 'Боря');
  assert.notEqual(receivers['Боря'], 'Аня');

  // Организатор не видит пары
  const adminAfter = await api.get(`/api/admin/${adminToken}`);
  assert.ok(!JSON.stringify(adminAfter.body).includes('receiver'));
});

test('анонимный чат работает в реальном времени и не раскрывает Санту', async () => {
  const { adminToken, tokens } = await createGroupWith(['Лена', 'Миша', 'Нина']);
  await api.post(`/api/admin/${adminToken}/draw`);

  const lena = (await api.get(`/api/me/${tokens['Лена']}`)).body;
  const receiverName = lena.receiver.name;
  const receiverToken = tokens[receiverName];

  // Подопечный слушает WebSocket
  const socket = connect(baseUrl, { auth: { token: receiverToken }, transports: ['websocket'] });
  await new Promise((resolve, reject) => {
    socket.on('connect', resolve);
    socket.on('connect_error', reject);
  });
  const received = new Promise((resolve) => socket.on('message', resolve));

  const sent = await api
    .post(`/api/me/${tokens['Лена']}/messages`)
    .send({ thread: 'receiver', body: 'Какой у тебя размер свитера?' });
  assert.equal(sent.status, 201);
  assert.equal(sent.body.mine, true);

  const evt = await received;
  socket.close();
  assert.equal(evt.thread, 'santa');
  assert.equal(evt.message.body, 'Какой у тебя размер свитера?');
  assert.equal(evt.message.mine, false);
  assert.ok(!JSON.stringify(evt).includes('Лена'), 'имя Санты не утекает');

  // Ответ подопечного виден Санте в его чате
  await api.post(`/api/me/${receiverToken}/messages`).send({ thread: 'santa', body: 'M 🙂' });
  const history = await api.get(`/api/me/${tokens['Лена']}/messages?thread=receiver`);
  assert.deepEqual(
    history.body.map((m) => [m.mine, m.body]),
    [
      [true, 'Какой у тебя размер свитера?'],
      [false, 'M 🙂'],
    ]
  );
});

test('статусы подарков и прогресс', async () => {
  const { adminToken, tokens } = await createGroupWith(['Оля', 'Петя', 'Рома']);
  const early = await api.patch(`/api/me/${tokens['Оля']}`).send({ giftStatus: 'bought' });
  assert.equal(early.status, 409, 'до жеребьёвки нельзя');

  await api.post(`/api/admin/${adminToken}/draw`);
  await api.patch(`/api/me/${tokens['Оля']}`).send({ giftStatus: 'bought' });
  await api.patch(`/api/me/${tokens['Петя']}`).send({ giftStatus: 'delivered' });
  const bad = await api.patch(`/api/me/${tokens['Рома']}`).send({ giftStatus: 'lost' });
  assert.equal(bad.status, 400);

  const admin = await api.get(`/api/admin/${adminToken}`);
  assert.deepEqual(admin.body.progress, { total: 3, bought: 2, delivered: 1 });
});

test('невыполнимые исключения дают понятную ошибку, сброс жеребьёвки работает', async () => {
  const { adminToken } = await createGroupWith(['С1', 'С2', 'С3']);
  const admin = await api.get(`/api/admin/${adminToken}`);
  const [a, b, c] = admin.body.participants.map((p) => p.id);
  await api.post(`/api/admin/${adminToken}/exclusions`).send({ aId: a, bId: b });
  const r = await api.post(`/api/admin/${adminToken}/draw`);
  assert.equal(r.status, 422);
  assert.match(r.body.error, /невозможно/);

  await api.delete(`/api/admin/${adminToken}/exclusions/${admin.body.exclusions[0]?.id ?? 0}`);
  const list = await api.get(`/api/admin/${adminToken}`);
  for (const e of list.body.exclusions) await api.delete(`/api/admin/${adminToken}/exclusions/${e.id}`);
  assert.equal((await api.post(`/api/admin/${adminToken}/draw`)).status, 200);
  assert.equal((await api.post(`/api/admin/${adminToken}/reset`)).status, 200);
  const after = await api.get(`/api/admin/${adminToken}`);
  assert.equal(after.body.group.status, 'open');
  assert.ok(c);
});

test('чужие и несуществующие токены отклоняются', async () => {
  assert.equal((await api.get('/api/me/nope')).status, 404);
  assert.equal((await api.get('/api/admin/nope')).status, 404);
  assert.equal((await api.get('/api/groups/nope')).status, 404);
});
