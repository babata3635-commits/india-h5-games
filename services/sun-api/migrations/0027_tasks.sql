-- 任务大厅（docs/contracts/tasks.md）：看视频、邀请好友。奖励本身走 ledger（type='bonus'），这里只记过程。

-- 看视频：开始看时记一行（要看几秒、给多少也在这时定下），满 min_sec 秒后才能领。claimed_at 不为空 = 已领。
CREATE TABLE task_watches (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id),
  video_id TEXT NOT NULL,
  min_sec INTEGER NOT NULL,
  reward INTEGER NOT NULL,
  started_at INTEGER NOT NULL,
  claimed_at INTEGER
);
CREATE INDEX task_watches_user ON task_watches (user_id, started_at);

-- 邀请：被邀请人（新账号）绑定邀请人。一个被邀请人只能绑一次。
-- status：pending = 等对方注册并玩满局数；paid = 已发；rejected = 同 IP/同设备等，不发
CREATE TABLE referrals (
  invitee_id TEXT PRIMARY KEY REFERENCES users (id),
  inviter_id TEXT NOT NULL REFERENCES users (id),
  bound_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'rejected')),
  reason TEXT,
  paid_at INTEGER
);
CREATE INDEX referrals_inviter ON referrals (inviter_id, status);

-- 防刷：记下每个账号用过的 IP 和设备（都是 HMAC 后的值，不存原文），邀请时对比双方。
CREATE TABLE user_marks (
  user_id TEXT NOT NULL REFERENCES users (id),
  kind TEXT NOT NULL CHECK (kind IN ('ip', 'dev')),
  value TEXT NOT NULL,
  seen_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, kind, value)
);
CREATE INDEX user_marks_value ON user_marks (kind, value);
