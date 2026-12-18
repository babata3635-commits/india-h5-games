-- 账号：手机号 / 邮箱 / Google 登录，游客升级，个人资料，收藏，可吊销的登录会话。
-- 编号说明：0004 是竞猜（rounds），0005 是支付（payments），本迁移只新建表，不动 ledger。

-- 登录身份。一个用户可以绑多个（手机 + 邮箱 + Google），一个身份只属于一个用户。
-- value：phone 是 E.164（+91XXXXXXXXXX），email 是小写，google 是 Google 账号的 sub。
CREATE TABLE identities (
  kind TEXT NOT NULL CHECK (kind IN ('phone', 'email', 'google')),
  value TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users (id),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (kind, value)
);
CREATE INDEX identities_user ON identities (user_id);

-- 个人资料。registered_at 非空 = 注册账号；deleted_at 非空 = 已注销或已并入别的账号。
CREATE TABLE profiles (
  user_id TEXT PRIMARY KEY REFERENCES users (id),
  nickname TEXT,
  avatar TEXT,
  lang TEXT,
  registered_at INTEGER,
  deleted_at INTEGER,
  updated_at INTEGER NOT NULL
);

-- 验证码：只存 HMAC，明文只发给用户。
CREATE TABLE otp_codes (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('phone', 'email')),
  target TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  consumed_at INTEGER
);
CREATE INDEX otp_target ON otp_codes (kind, target, created_at);

-- 注册账号的登录会话（token v2 带 sid）。登出、注销时吊销。
CREATE TABLE auth_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id),
  method TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER
);
CREATE INDEX auth_sessions_user ON auth_sessions (user_id);

CREATE TABLE favorites (
  user_id TEXT NOT NULL REFERENCES users (id),
  game_slug TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, game_slug)
);

-- 大厅的"最近玩过"（所有游戏，包括不接阳光的）。每个游戏一行。
CREATE TABLE play_history (
  user_id TEXT NOT NULL REFERENCES users (id),
  game_slug TEXT NOT NULL,
  plays INTEGER NOT NULL DEFAULT 1,
  last_played_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, game_slug)
);
CREATE INDEX play_history_recent ON play_history (user_id, last_played_at);
