-- sun-api v1 初始表结构。所有时间都是毫秒时间戳（UTC）。金额单位：Sun（整数）。

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  device_hash TEXT NOT NULL UNIQUE,
  balance INTEGER NOT NULL DEFAULT 0 CHECK (balance >= 0),
  stars INTEGER NOT NULL DEFAULT 0 CHECK (stars >= 0),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'banned')),
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL
);

-- 账本：只增不改。users.balance 与账本在同一个事务里维护，balance_after 是该笔之后的余额。
CREATE TABLE ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users (id),
  type TEXT NOT NULL CHECK (type IN ('redeem', 'spend', 'adjust', 'bonus')),
  amount INTEGER NOT NULL,
  balance_after INTEGER NOT NULL CHECK (balance_after >= 0),
  ref TEXT NOT NULL,
  game_id TEXT,
  item TEXT,
  note TEXT,
  created_at INTEGER NOT NULL,
  UNIQUE (type, ref)
);
CREATE INDEX ledger_user ON ledger (user_id, id);
CREATE INDEX ledger_time ON ledger (created_at);

CREATE TRIGGER ledger_no_update BEFORE UPDATE ON ledger BEGIN SELECT RAISE(ABORT, 'ledger is append-only'); END;
CREATE TRIGGER ledger_no_delete BEFORE DELETE ON ledger BEGIN SELECT RAISE(ABORT, 'ledger is append-only'); END;

CREATE TABLE key_batches (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('generated', 'legacy')),
  amount INTEGER,
  count INTEGER NOT NULL,
  source TEXT NOT NULL,
  note TEXT,
  expires_at INTEGER,
  revoked_at INTEGER,
  created_at INTEGER NOT NULL
);

-- Key 只存哈希（HMAC-SHA256 + 服务端 pepper），明文只在生成时返回一次。
CREATE TABLE keys (
  id TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL UNIQUE,
  hint TEXT NOT NULL,
  batch_id TEXT NOT NULL REFERENCES key_batches (id),
  kind TEXT NOT NULL CHECK (kind IN ('generated', 'legacy')),
  amount INTEGER NOT NULL CHECK (amount > 0),
  redeemed_by TEXT REFERENCES users (id),
  redeemed_at INTEGER,
  redemption_id TEXT UNIQUE
);
CREATE INDEX keys_batch ON keys (batch_id);
CREATE INDEX keys_redeemed_by ON keys (redeemed_by);

CREATE TABLE orders (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id),
  client_order_id TEXT NOT NULL,
  game_id TEXT NOT NULL,
  item TEXT NOT NULL,
  level INTEGER,
  price INTEGER NOT NULL CHECK (price >= 0),
  created_at INTEGER NOT NULL,
  session_id TEXT,
  consumed_at INTEGER,
  UNIQUE (user_id, client_order_id)
);
CREATE INDEX orders_time ON orders (created_at);

-- level = 0 表示该道具的默认价格；game_id = '*' 表示所有游戏的默认价格。
CREATE TABLE prices (
  game_id TEXT NOT NULL,
  item TEXT NOT NULL,
  level INTEGER NOT NULL DEFAULT 0,
  price INTEGER NOT NULL CHECK (price >= 0),
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (game_id, item, level)
);

-- 占位价格，玩法组的 content/economy/prices.json 定稿后用 PUT /v1/admin/prices 覆盖。
INSERT INTO prices (game_id, item, level, price, updated_at) VALUES
  ('*', 'revive', 0, 5000, 0),
  ('*', 'skip_level', 0, 10000, 0),
  ('*', 'extra_moves', 0, 3000, 0),
  ('*', 'hint', 0, 2000, 0),
  ('*', 'reroll', 0, 2000, 0);

-- 每个游戏的分数合理性上限；没有配置的游戏用环境变量里的默认值。
CREATE TABLE game_limits (
  game_id TEXT PRIMARY KEY,
  max_score_per_sec INTEGER NOT NULL,
  max_score_base INTEGER NOT NULL DEFAULT 0,
  max_level INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id),
  game_id TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  ended_at INTEGER,
  score INTEGER,
  level INTEGER,
  tickets_used INTEGER NOT NULL DEFAULT 0,
  stars_awarded INTEGER NOT NULL DEFAULT 0,
  flags TEXT NOT NULL DEFAULT ''
);
CREATE INDEX sessions_user ON sessions (user_id, ended_at);

CREATE TABLE rate_limits (
  bucket TEXT NOT NULL,
  window INTEGER NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (bucket, window)
);

CREATE TABLE admin_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  action TEXT NOT NULL,
  detail TEXT NOT NULL,
  ip TEXT,
  created_at INTEGER NOT NULL
);
