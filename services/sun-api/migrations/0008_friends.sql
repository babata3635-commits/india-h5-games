-- 好友和好友之间互转 Sun（只能转给已互加的好友，不能提现、不能换钱）。
-- 编号：0005 支付、0006 账号留给别的线程，本迁移用 0008。

-- 账本新增 transfer_out（转出，负数）和 transfer_in（转入，正数）。
-- SQLite 改不了 CHECK，只能重建表（原样复制，id 不变）。这里写的是完整类型列表：
-- 以后再有迁移重建 ledger，必须带上 transfer_out / transfer_in，否则复制旧数据会失败。
CREATE TABLE ledger_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users (id),
  type TEXT NOT NULL CHECK (type IN ('redeem', 'spend', 'adjust', 'bonus', 'purchase', 'bet', 'win', 'transfer_out', 'transfer_in')),
  amount INTEGER NOT NULL,
  balance_after INTEGER NOT NULL CHECK (balance_after >= 0),
  ref TEXT NOT NULL,
  game_id TEXT,
  item TEXT,
  note TEXT,
  created_at INTEGER NOT NULL,
  UNIQUE (type, ref)
);
INSERT INTO ledger_new (id, user_id, type, amount, balance_after, ref, game_id, item, note, created_at)
  SELECT id, user_id, type, amount, balance_after, ref, game_id, item, note, created_at FROM ledger;
DROP TABLE ledger;
ALTER TABLE ledger_new RENAME TO ledger;
CREATE INDEX ledger_user ON ledger (user_id, id);
CREATE INDEX ledger_time ON ledger (created_at);
CREATE INDEX ledger_user_type_time ON ledger (user_id, type, created_at);
CREATE TRIGGER ledger_no_update BEFORE UPDATE ON ledger BEGIN SELECT RAISE(ABORT, 'ledger is append-only'); END;
CREATE TRIGGER ledger_no_delete BEFORE DELETE ON ledger BEGIN SELECT RAISE(ABORT, 'ledger is append-only'); END;

-- 每个用户一个公开的好友码（加好友用），第一次打开好友页时生成。对外只露好友码，不露 userId。
CREATE TABLE friend_codes (
  user_id TEXT PRIMARY KEY REFERENCES users (id),
  code TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL
);

-- 好友申请。同一对人同时只有一条待处理的申请。
CREATE TABLE friend_requests (
  from_user TEXT NOT NULL REFERENCES users (id),
  to_user TEXT NOT NULL REFERENCES users (id),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (from_user, to_user)
);
CREATE INDEX friend_requests_to ON friend_requests (to_user, created_at);

-- 好友关系，双向各一行。since = 成为好友的时间（新好友要过一段时间才能转账）。
CREATE TABLE friends (
  user_id TEXT NOT NULL REFERENCES users (id),
  friend_id TEXT NOT NULL REFERENCES users (id),
  since INTEGER NOT NULL,
  PRIMARY KEY (user_id, friend_id)
);

-- 转账记录。(from_user, client_transfer_id) 唯一 = 重试不会重复转。
CREATE TABLE transfers (
  id TEXT PRIMARY KEY,
  from_user TEXT NOT NULL REFERENCES users (id),
  to_user TEXT NOT NULL REFERENCES users (id),
  amount INTEGER NOT NULL CHECK (amount > 0),
  client_transfer_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE (from_user, client_transfer_id)
);
CREATE INDEX transfers_from ON transfers (from_user, created_at);
CREATE INDEX transfers_to ON transfers (to_user, created_at);
CREATE INDEX transfers_time ON transfers (created_at);

-- 运营后台可以直接改的设置（不用重新部署）。value 是 JSON。
CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
