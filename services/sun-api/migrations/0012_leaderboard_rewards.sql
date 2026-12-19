-- 消耗排行榜奖励：日榜（印度时间每天 0 点）和周榜（周一 0 点）结算，前八名各发一个兑换 Key。
-- 只加列和新表，不动 ledger。依赖 0001（keys）和 0006（profiles）。

-- 专属 Key：owner_user_id 非空时只有这个用户能兑换（奖励 Key 不能转卖）。普通 Key 为空，不受影响。
ALTER TABLE keys ADD COLUMN owner_user_id TEXT REFERENCES users (id);

-- 每个周期只结算一次（先插这一行占位，插不进去说明已经结算过）。
CREATE TABLE leaderboard_settlements (
  period TEXT NOT NULL CHECK (period IN ('day', 'week')),
  period_start INTEGER NOT NULL,
  period_end INTEGER NOT NULL,
  winners INTEGER NOT NULL DEFAULT 0,
  total INTEGER NOT NULL DEFAULT 0,
  settled_at INTEGER NOT NULL,
  PRIMARY KEY (period, period_start)
);

-- 发奖记录。code 是 Key 明文：只返回给获奖者本人（个人中心「我的奖励」），运营后台只显示末 4 位。
CREATE TABLE leaderboard_rewards (
  id TEXT PRIMARY KEY,
  period TEXT NOT NULL CHECK (period IN ('day', 'week')),
  period_start INTEGER NOT NULL,
  rank INTEGER NOT NULL,
  user_id TEXT NOT NULL REFERENCES users (id),
  spent INTEGER NOT NULL,
  amount INTEGER NOT NULL,
  key_id TEXT NOT NULL REFERENCES keys (id),
  code TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE (period, period_start, rank)
);
CREATE INDEX leaderboard_rewards_user ON leaderboard_rewards (user_id, created_at);
CREATE INDEX leaderboard_rewards_time ON leaderboard_rewards (created_at);
