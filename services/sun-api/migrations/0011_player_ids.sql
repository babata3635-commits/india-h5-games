-- 统一玩家 ID + 自定义用户名。
-- 每个用户一个 8 位数字玩家 ID（首位非 0），个人中心显示、加好友、转阳光、ID + 密码登录都用它。
-- 存在原来的 friend_codes 表里（code 列）：旧的 8 位字母数字好友码由代码在用户下次打开时换成数字 ID。
-- 已经设过 ID + 密码的用户：玩家 ID = 原来的登录 ID，不变。

-- 万一有旧好友码恰好和某个登录 ID 相同（极小概率），先让出来，那个用户的 ID 之后会重新生成
DELETE FROM friend_codes WHERE code IN (SELECT login_id FROM password_logins);
DELETE FROM friend_codes WHERE user_id IN (SELECT user_id FROM password_logins);
INSERT INTO friend_codes (user_id, code, created_at)
  SELECT user_id, login_id, created_at FROM password_logins;

-- 自定义用户名（可用来登录，不区分大小写，唯一）。只有设了密码的账号才有。
ALTER TABLE password_logins ADD COLUMN username TEXT;
CREATE UNIQUE INDEX password_logins_username ON password_logins (lower(username)) WHERE username IS NOT NULL;
