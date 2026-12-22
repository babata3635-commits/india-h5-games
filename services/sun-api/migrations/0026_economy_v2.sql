-- 经营核心 v2（docs/contracts/economy-v2.md）：阳光桶、经验军衔、开局记录、个人最好成绩。
-- 不重建 ledger：开局费走钱包的部分记 type='spend' item='play'，退还记 adjust。

-- 阳光桶：bucket 为 NULL = 满（新用户、老用户改版时都是满桶）；bucket_at = 上次结算的时间（ms）
ALTER TABLE users ADD COLUMN bucket INTEGER;
ALTER TABLE users ADD COLUMN bucket_at INTEGER;
ALTER TABLE users ADD COLUMN xp INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN free_plays_used INTEGER NOT NULL DEFAULT 0;
-- 上次拿到「每日首局」经验的日子（统计时区的天数）
ALTER TABLE users ADD COLUMN xp_day INTEGER NOT NULL DEFAULT 0;

CREATE TABLE plays (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id),
  client_play_id TEXT NOT NULL,
  game_id TEXT NOT NULL,
  level INTEGER,
  fee INTEGER NOT NULL DEFAULT 0,
  from_bucket INTEGER NOT NULL DEFAULT 0,
  from_wallet INTEGER NOT NULL DEFAULT 0,
  free INTEGER NOT NULL DEFAULT 0,
  party INTEGER NOT NULL DEFAULT 0,
  xp_start INTEGER NOT NULL DEFAULT 0,
  xp_end INTEGER NOT NULL DEFAULT 0,
  started_at INTEGER NOT NULL,
  ended_at INTEGER,
  refunded_at INTEGER,
  score INTEGER,
  cleared INTEGER,
  flags TEXT NOT NULL DEFAULT '',
  UNIQUE (user_id, client_play_id)
);
CREATE INDEX plays_user_time ON plays (user_id, started_at);
CREATE INDEX plays_game_time ON plays (game_id, started_at);

CREATE TABLE game_bests (
  user_id TEXT NOT NULL REFERENCES users (id),
  game_id TEXT NOT NULL,
  best_score INTEGER NOT NULL DEFAULT 0,
  best_level INTEGER NOT NULL DEFAULT 0,
  plays INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, game_id)
);
CREATE INDEX game_bests_rank ON game_bests (game_id, best_score DESC);

-- 老玩家经验：累计消耗（道具 + 竞猜下注）每 1000 阳光 10 经验。
-- 旧门槛 3万/10万/50万/200万… 换算成 300/1000/5000/20000…，都不低于新门槛，所以没有人降级。
UPDATE users SET xp = (
  SELECT COALESCE(-SUM(l.amount), 0) / 100 FROM ledger l
  WHERE l.user_id = users.id AND l.type IN ('spend', 'bet')
);

-- 改版前注册的账号补 30,000（注册奖励从 2 万提到 5 万，老玩家看齐）。
UPDATE users SET balance = balance + 30000
WHERE status = 'active' AND id IN (
  SELECT user_id FROM profiles WHERE registered_at IS NOT NULL AND deleted_at IS NULL
);
INSERT OR IGNORE INTO ledger (user_id, type, amount, balance_after, ref, note, created_at)
SELECT u.id, 'bonus', 30000, u.balance, 'register-topup:' || u.id, 'register-topup', CAST(strftime('%s', 'now') AS INTEGER) * 1000
FROM users u
WHERE u.status = 'active' AND u.id IN (
  SELECT user_id FROM profiles WHERE registered_at IS NOT NULL AND deleted_at IS NULL
);
