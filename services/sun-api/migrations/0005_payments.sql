-- 充值支付：档位表、支付订单、支付平台回调记录；账本新增 purchase 类型。

-- 账本的 type 有 CHECK 约束，SQLite 改不了约束，只能重建表（原样复制数据，id 不变）。
-- bet / win 是竞猜玩法（0007）、transfer_out / transfer_in 是好友互转（0008）用的类型：各迁移都写完整列表，先后顺序无所谓。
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
CREATE TRIGGER ledger_no_update BEFORE UPDATE ON ledger BEGIN SELECT RAISE(ABORT, 'ledger is append-only'); END;
CREATE TRIGGER ledger_no_delete BEFORE DELETE ON ledger BEGIN SELECT RAISE(ABORT, 'ledger is append-only'); END;

-- 充值档位。价格只在服务端：inr_paise 给银行卡/UPI（卢比），usd_cents 给 PayPal 和数字货币（美元）。
-- sun_base 是不含赠送的标准数量（1 INR = 1000 Sun）；first_only 档位每个用户只能享受一次。
CREATE TABLE pay_packages (
  id TEXT PRIMARY KEY,
  inr_paise INTEGER NOT NULL CHECK (inr_paise > 0),
  usd_cents INTEGER NOT NULL CHECK (usd_cents > 0),
  sun INTEGER NOT NULL CHECK (sun > 0),
  sun_base INTEGER NOT NULL CHECK (sun_base > 0),
  first_only INTEGER NOT NULL DEFAULT 0,
  best INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  sort INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

-- 和大厅充值页原来展示的档位一致。美元价按 1 USD ≈ 90 INR 取整，上线前请按实际汇率调整。
INSERT INTO pay_packages (id, inr_paise, usd_cents, sun, sun_base, first_only, best, sort, updated_at) VALUES
  ('inr50', 5000, 59, 150000, 50000, 1, 0, 1, 0),
  ('inr100', 10000, 119, 100000, 100000, 0, 0, 2, 0),
  ('inr200', 20000, 229, 200000, 200000, 0, 0, 3, 0),
  ('inr500', 50000, 559, 600000, 500000, 0, 0, 4, 0),
  ('inr1000', 100000, 1119, 1000000, 1000000, 0, 0, 5, 0),
  ('inr2000', 200000, 2229, 2000000, 2000000, 0, 0, 6, 0),
  ('inr5000', 500000, 5559, 10000000, 5000000, 0, 1, 7, 0);

-- 支付订单。金额、币种、Sun 数量在下单时由服务端按档位写死，之后不再变。
-- status：created（已下单，等付款）→ paid（已入账）；failed / expired / refunded 为终态以外的标记。
-- 入账只发生一次：created/failed/expired → paid 的那条 UPDATE 命中时才加余额、写账本。
CREATE TABLE pay_orders (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id),
  package_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  method TEXT NOT NULL,
  currency TEXT NOT NULL,
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  sun INTEGER NOT NULL CHECK (sun > 0),
  sun_base INTEGER NOT NULL CHECK (sun_base > 0),
  first_only INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'created'
    CHECK (status IN ('created', 'paid', 'failed', 'expired', 'refunded')),
  provider_ref TEXT,
  checkout_url TEXT,
  return_url TEXT,
  client_order_id TEXT,
  sun_credited INTEGER,
  credit_id TEXT UNIQUE,
  test INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  paid_at INTEGER,
  updated_at INTEGER NOT NULL,
  UNIQUE (user_id, client_order_id)
);
CREATE INDEX pay_orders_user ON pay_orders (user_id, created_at);
CREATE INDEX pay_orders_ref ON pay_orders (provider, provider_ref);
CREATE INDEX pay_orders_time ON pay_orders (created_at);

-- 支付平台回调记录（验签通过的才会写入）。同一个事件重复送达时只处理一次。
CREATE TABLE pay_events (
  provider TEXT NOT NULL,
  event_id TEXT NOT NULL,
  order_id TEXT,
  kind TEXT NOT NULL,
  outcome TEXT NOT NULL,
  received_at INTEGER NOT NULL,
  PRIMARY KEY (provider, event_id)
);
