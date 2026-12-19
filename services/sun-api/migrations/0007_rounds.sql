-- 竞猜类游戏（Patang Hi-Lo、Rickshaw Rally）的对局。
-- 结果由服务端随机产生并在服务端结算；赢得的 Sun 只能在游戏里用，没有任何提现或转账接口。

-- ledger 增加 bet（押注）和 win（派奖）两种类型。
-- SQLite 不能改 CHECK，只能重建表。类型列表与支付线程的 0005 约定为同一份完整列表，
-- 谁先跑都一样；索引和只追加触发器一起重建。
CREATE TABLE ledger_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users (id),
  type TEXT NOT NULL CHECK (type IN ('redeem', 'spend', 'adjust', 'bonus', 'purchase', 'bet', 'win')),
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
CREATE TRIGGER ledger_no_update BEFORE UPDATE ON ledger BEGIN SELECT RAISE(ABORT, 'ledger is append-only'); END;
CREATE TRIGGER ledger_no_delete BEFORE DELETE ON ledger BEGIN SELECT RAISE(ABORT, 'ledger is append-only'); END;
-- 今日押注/输赢按用户和时间查
CREATE INDEX ledger_user_type_time ON ledger (user_id, type, created_at);

-- 一局。state 是规则的完整内部状态（JSON），只在服务端；给客户端的是 rules.view(state)。
CREATE TABLE rounds (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id),
  game_id TEXT NOT NULL,
  client_round_id TEXT NOT NULL,
  seq INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('open', 'settled')),
  stake INTEGER NOT NULL DEFAULT 0 CHECK (stake >= 0),
  payout INTEGER NOT NULL DEFAULT 0 CHECK (payout >= 0),
  state TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (user_id, client_round_id)
);
-- 每个用户每个游戏同时最多一局没结束的
CREATE UNIQUE INDEX rounds_one_open ON rounds (user_id, game_id) WHERE status = 'open';
CREATE INDEX rounds_time ON rounds (created_at);

-- 每一步操作。(round_id, action_id) 唯一 = 幂等；(round_id, seq) 唯一 = 同一步只能走一次。
CREATE TABLE round_actions (
  round_id TEXT NOT NULL REFERENCES rounds (id),
  action_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  debit INTEGER NOT NULL DEFAULT 0,
  payout INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (round_id, action_id),
  UNIQUE (round_id, seq)
);

-- 运营可调的每个竞猜游戏参数（押注范围、返奖率、开关）。没有行就用代码里的默认值。
CREATE TABLE wager_games (
  game_id TEXT PRIMARY KEY,
  config TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
