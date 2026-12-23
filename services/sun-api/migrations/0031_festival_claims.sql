-- 节日活动的实物奖（docs/contracts/festival.md）。只新增一张表，不动现有表。
-- 砸中实物奖时和 festival_draws 在同一个事务里各写一行；中奖记录绑定账号，不能转给别人。
-- status：pending = 等玩家填收货信息；submitted = 已填，等后台处理；shipped = 已发货；rejected = 不发（后台写原因）
-- 收货信息是个人信息：只有本人和后台能看；账号注销时清空（accounts.ts 的 deleteAccount）。
CREATE TABLE festival_claims (
  id TEXT PRIMARY KEY REFERENCES festival_draws (id),
  event_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users (id),
  prize_id TEXT NOT NULL,
  -- 中奖当时的奖品名（之后后台改名、删奖都不影响这条记录）
  prize_en TEXT NOT NULL,
  prize_hi TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'submitted', 'shipped', 'rejected')),
  name TEXT,
  phone TEXT,
  line1 TEXT,
  line2 TEXT,
  city TEXT,
  state TEXT,
  pin TEXT,
  -- 后台填：快递单号、备注（拒绝原因也写在这里，玩家能看到）
  tracking TEXT,
  note TEXT,
  created_at INTEGER NOT NULL,
  submitted_at INTEGER,
  updated_at INTEGER NOT NULL
);
CREATE INDEX festival_claims_user ON festival_claims (user_id, created_at);
CREATE INDEX festival_claims_status ON festival_claims (status, created_at);
