# 账号 API（sun-api v1）

注册 / 登录 / 个人中心。钱包、Key、扣费接口见 [wallet-api.md](wallet-api.md)。所有判断都在服务端，前端只负责展示。

## 账号模型

- **游客**：`POST /v1/auth/guest`（deviceId）。token 是 `v1.<userId>.<exp>.<sig>`，不能吊销。
- **注册账号**：至少有一种登录方式（8 位 ID + 密码，或手机号 `+91XXXXXXXXXX`、邮箱、Google）。token 是 `v2.<userId>.<exp>.<sid>.<sig>`，`sid` 对应 `auth_sessions` 一行，登出 / 注销时吊销。
- 所有需要登录的接口两种 token 都认（`Authorization: Bearer …`）。游客升级或并入后，旧的 v1 token 作废。
- 一个身份只属于一个账号；一个账号每种身份最多一个（换绑会替换）。

## 登录方式

`GET /v1/auth/methods` → `{ password, phone, whatsapp, email, googleClientId, testMode }`，大厅据此决定显示哪些入口。`password` 总是 `true`（不依赖服务商）；`phone` 指短信。

| 方式            | 需要的配置（wrangler secret / vars）                                                                                                                                                             |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| ID + 密码       | 不需要配置                                                                                                                                                                                       |
| WhatsApp 验证码 | `WHATSAPP_TOKEN`、`WHATSAPP_PHONE_NUMBER_ID`（Meta WhatsApp Cloud API；可选 `WHATSAPP_TEMPLATE` 默认 `login_code`、`WHATSAPP_LANG` 默认 `en`，模板须是带"复制验证码"按钮的 Authentication 模板） |
| 手机号验证码    | `MSG91_AUTH_KEY`、`MSG91_TEMPLATE_ID`（模板需在印度 DLT 备案，变量 `##otp##`）                                                                                                                   |
| 邮箱验证码      | `RESEND_API_KEY`（密钥）；`EMAIL_FROM` 已在 wrangler.jsonc 设为 `SunQQ <login@sunqq.app>`，sunqq.app 需在 Resend 验证                                                                            |
| Google          | `GOOGLE_CLIENT_ID`（Google Cloud 的 Web OAuth 客户端，授权来源加上大厅域名）                                                                                                                     |
| 测试模式        | `OTP_TEST_MODE=true`：不发短信/邮件，验证码放在返回的 `devCode` 里。**生产不要开。**                                                                                                             |

## 验证码

`POST /v1/auth/otp/send` `{ channel: "phone"|"email", target, via?: "sms"|"whatsapp" }`（`via` 只对手机号有效，默认 `sms`）
→ `{ otpId, expiresAt, resendAfter, devCode? }`

- 手机号只收印度号码，`+91` / `0` / `91` 前缀和空格都会被规范化。邮箱转小写。
- 同一号码 60 秒内不能重发（429，带 `retryAfter`），每号码每小时 5 次，每 IP 每 10 分钟 30 次。
- 验证码 6 位、10 分钟有效、只存 HMAC。

`POST /v1/auth/otp/verify` `{ otpId, code }`（可带当前 token）
→ `{ token?, expiresAt?, userId, isNew, upgraded, merged, linked }`

- 错 5 次作废（`OTP_INVALID` 带 `attemptsLeft`，之后 `OTP_EXPIRED`）；用过的码不能再用。
- 带的 token 决定结果：

| 当前           | 身份是新的                                     | 身份已属于某账号                                                    |
| -------------- | ---------------------------------------------- | ------------------------------------------------------------------- |
| 没有 token     | 新建注册账号（`isNew`）                        | 登录该账号                                                          |
| 游客 token     | 游客**升级**为注册账号，余额不变（`upgraded`） | 登录该账号，游客余额/收藏/最近玩过**并入**（`merged` = 并入的 Sun） |
| 注册账号 token | **绑定**到当前账号（`linked`，不返回新 token） | `IDENTITY_TAKEN`（409），除非就是自己                               |

并入时账本记两笔 `adjust`：游客 `merge-out:<guestId>`（负数），账号 `merge-in:<guestId>`（正数），同一事务里完成，只会并一次。

`POST /v1/auth/google` `{ idToken }`：Google Identity Services 返回的 ID token（RS256，服务端用 Google JWKS 校验 aud/iss/exp）。结果和规则同上。

## 玩家 ID 和用户名

- **玩家 ID**：每个用户（游客也有）一个 8 位数字（首位非 0），分配后不变，游客升级后保留。个人中心显示、加好友、转阳光、密码登录都用它。存在 `friend_codes.code`（迁移 0011）。`/v1/me` 返回 `playerId`（`shortId` 同值，旧字段）。
- **用户名**：设密码时可自定义，2–30 个字符，任何语言的文字（含印地语）、数字、符号都行，空白会去掉，不能像 8 位玩家 ID，不区分大小写唯一，保留词（admin、khelo24 等）不能用。设了就不能改；没设的可用 `PUT /v1/me/username {username}` 补一次。没起昵称时昵称默认用用户名（像手机号或邮箱的除外，昵称是公开的）。占用返回 `USERNAME_TAKEN`（409）。

## 用户名 / ID + 密码

`POST /v1/auth/password/register` `{ password, username? }`（可带当前 token）→ 同 otp/verify 的返回，另加 `loginId`（= 玩家 ID）。

- 密码 6–64 字符，内容不限（用户定）。PBKDF2-SHA256 10 万次 + 随机盐。
- 没 token → 新建注册账号；游客 token → 游客升级（余额不变）；注册账号 token → 给当前账号加 ID（`linked`，不返回新 token），已有 ID 时 `IDENTITY_TAKEN`。每 IP 每小时 20 次。

`POST /v1/auth/password/login` `{ login, password }`（`login` = 用户名或 8 位玩家 ID；旧字段 `loginId` 也认）（可带游客 token，余额并入，规则同上表）

- ID 里的空格和 `-` 会被去掉。ID 不存在和密码错都返回 `PASSWORD_WRONG`（**400**，不是 401，避免前端当成登录失效）。
- 同一 ID 每小时错 10 次锁定（429）；每 IP 每 10 分钟 60 次。

`PUT /v1/me/password` `{ oldPassword, newPassword }` → `{ loginId }`。旧密码错 `PASSWORD_WRONG`；没 ID 时 `NOT_FOUND`。成功后吊销本账号**其他**所有登录会话。

找回密码：没有。只有 ID 的账号忘了密码就找不回，大厅在建 ID 后提醒玩家截图保存，并建议再绑手机 / 邮箱。

## 登出

`POST /v1/auth/logout`：吊销当前 v2 会话（其他设备不受影响）。游客 token 调用无效果。

## 个人中心

| 接口                                    | 说明                                                                                                                                                                                                                                                   |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /v1/me`                            | `{ userId, shortId, playerId, username, registered, registeredAt, createdAt, nickname, bio, avatar, lang, phone, email, google, loginId, balance, stars, status, ban }`。手机号/邮箱已打码，`loginId` 不打码（是登录账号名）。`ban` 见 moderation.md。 |
| `PUT /v1/me`                            | `{ nickname?, avatar?, lang?, bio? }`。签名最多 50 字符，空字符串 = 删除。昵称 2–20 字符（去掉控制字符和 `<>`）；头像只能是 accounts.ts 里 `AVATARS` 之一；语言 `en` / `hi`。返回新的 `/me`。                                                          |
| `POST /v1/me/delete`                    | `{ confirm: "DELETE" }`。解绑所有身份（号码可重新注册）、清资料/收藏/最近玩过、吊销所有登录。剩余 Sun 作废；账本作为财务记录保留。                                                                                                                     |
| `GET /v1/me/favorites`                  | `{ items: [{ slug, at }] }`，最多 200 个                                                                                                                                                                                                               |
| `PUT` / `DELETE /v1/me/favorites/:slug` | 收藏 / 取消                                                                                                                                                                                                                                            |
| `GET /v1/me/history?limit=`             | 最近玩过 `{ items: [{ slug, plays, at }] }`                                                                                                                                                                                                            |
| `POST /v1/me/history`                   | `{ slug }`，大厅点开游戏时记一次（每用户每分钟 60 次）                                                                                                                                                                                                 |
| `GET /v1/wallet/ledger?type=`           | 流水，可按类型筛选：`redeem`（Key 兑换记录）、`purchase`（充值记录）、`spend`、`bet`、`win`、`adjust`、`bonus`                                                                                                                                         |

## 错误码

`PASSWORD_WRONG`(400) · `OTP_UNAVAILABLE`(503) 没配服务商或发送失败 · `OTP_INVALID`(400) · `OTP_EXPIRED`(410) · `IDENTITY_TAKEN`(409) · `ACCOUNT_DELETED`(403) · `GOOGLE_UNAVAILABLE`(503) · `GOOGLE_INVALID`(401) · `RATE_LIMITED`(429，带 `retryAfter`)

## 数据表（迁移 0006_accounts.sql、0010_password_login.sql）

`identities`、`profiles`、`otp_codes`（每天 cron 清理两天前的）、`auth_sessions`、`favorites`、`play_history`；0010 加 `password_logins`（login_id、user_id 唯一、哈希、盐、迭代次数），0011 加 `username`（`lower(username)` 唯一索引）并把玩家 ID 统一到 `friend_codes`。不改 `users`、`ledger` 结构。注销账号时删除 ID。
