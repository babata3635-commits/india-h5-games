-- 随机 ID + 密码登录（不依赖短信/邮件服务商）。
-- login_id 是系统生成的 8 位数字，玩家注册后要记下来；密码只存 PBKDF2-SHA256 哈希。
CREATE TABLE password_logins (
  login_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE REFERENCES users (id),
  pw_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  iterations INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
