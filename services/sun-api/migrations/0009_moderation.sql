-- 用户管理：禁用（到期自动解除）、拉黑（永久），封禁记录，个人签名。
-- 编号说明：0005 支付、0006 账号、0008 好友互转，本迁移只加列和新表，不动 ledger。
-- 依赖 0006（profiles 表），要在 0006 之后跑。

-- users.status = 'banned' 时：ban_until 非空 = 禁用到这个时间；为空 = 拉黑（永久）。
ALTER TABLE users ADD COLUMN ban_until INTEGER;
ALTER TABLE users ADD COLUMN ban_reason TEXT;
ALTER TABLE users ADD COLUMN banned_at INTEGER;
CREATE INDEX users_status ON users (status, ban_until);

-- 个人签名，最多 50 个字符（接口里检查）。
ALTER TABLE profiles ADD COLUMN bio TEXT;

-- 封禁、解封、清除资料的记录（运营后台的"处理记录"）。
CREATE TABLE user_actions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users (id),
  action TEXT NOT NULL CHECK (action IN ('suspend', 'blacklist', 'unban', 'expire', 'clear_bio', 'clear_nickname')),
  until INTEGER,
  reason TEXT,
  detail TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX user_actions_user ON user_actions (user_id, id);
