-- 节日活动·砸金蛋（docs/contracts/festival.md）。只新增一张表，不动现有表。
-- 阳光奖本身走 ledger（type='bonus'，ref = festival:<活动>:<用户>:<日>:<第几次>），这里记每一次砸蛋的结果，
-- 用来算当天已砸次数、全站当天已发、每个奖的已出数量，以及后台的中奖记录。
CREATE TABLE festival_draws (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users (id),
  -- 统计时区（印度时间）的第几天
  day INTEGER NOT NULL,
  -- 这个人当天第几次砸（从 1 起）。UNIQUE 保证连点、并发只成一次
  seq INTEGER NOT NULL,
  prize_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  amount INTEGER NOT NULL DEFAULT 0,
  -- 抽到的奖因为库存或预算用完被换成保底奖时，记原来抽到的是哪个
  rolled TEXT,
  created_at INTEGER NOT NULL,
  UNIQUE (event_id, user_id, day, seq)
);
CREATE INDEX festival_draws_day ON festival_draws (event_id, day);
CREATE INDEX festival_draws_prize ON festival_draws (event_id, prize_id);
CREATE INDEX festival_draws_time ON festival_draws (created_at);
