-- Схема базы данных «Тайный Санта».
-- Выполняется при каждом старте сервера, поэтому все команды идемпотентны.

CREATE TABLE IF NOT EXISTS groups (
  id            TEXT PRIMARY KEY,                -- публичный id для ссылки-приглашения
  admin_token   TEXT NOT NULL UNIQUE,            -- секрет организатора
  name          TEXT NOT NULL,
  description   TEXT NOT NULL DEFAULT '',
  budget        INTEGER,                         -- в рублях, может быть не задан
  exchange_date DATE,
  status        TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'drawn')),
  drawn_at      TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS participants (
  id          SERIAL PRIMARY KEY,
  group_id    TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  token       TEXT NOT NULL UNIQUE,              -- личная секретная ссылка участника
  name        TEXT NOT NULL,
  wishlist    TEXT NOT NULL DEFAULT '',
  dislikes    TEXT NOT NULL DEFAULT '',          -- «что дарить точно не надо»
  gift_status TEXT NOT NULL DEFAULT 'none' CHECK (gift_status IN ('none', 'bought', 'delivered')),
  receiver_id INTEGER REFERENCES participants(id) ON DELETE SET NULL,
  revealed    BOOLEAN NOT NULL DEFAULT FALSE,    -- участник уже «распаковал» подопечного
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS participants_group_name_uniq
  ON participants (group_id, lower(name));
CREATE INDEX IF NOT EXISTS participants_group_idx ON participants (group_id);

-- Пары, которым нельзя выпадать друг другу (симметрично).
CREATE TABLE IF NOT EXISTS exclusions (
  id       SERIAL PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  a_id     INTEGER NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  b_id     INTEGER NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  CHECK (a_id <> b_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS exclusions_pair_uniq
  ON exclusions (group_id, LEAST(a_id, b_id), GREATEST(a_id, b_id));

-- Анонимный чат: переписка внутри пары «Санта → подопечный».
CREATE TABLE IF NOT EXISTS messages (
  id          SERIAL PRIMARY KEY,
  group_id    TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  santa_id    INTEGER NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  receiver_id INTEGER NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  sender      TEXT NOT NULL CHECK (sender IN ('santa', 'receiver')),
  body        TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS messages_pair_idx ON messages (santa_id, receiver_id, id);
