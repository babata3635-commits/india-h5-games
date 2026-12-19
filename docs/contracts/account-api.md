# 账号 API（sun-api v1）

注册 / 登录 / 个人中心。钱包、Key、扣费接口见 [wallet-api.md](wallet-api.md)。所有判断都在服务端，前端只负责展示。

## 账号模型

- **游客**：`POST /v1/auth/guest`（deviceId）。token 是 `v1.<userId>.<exp>.<sig>`，不能吊销。
- **注册账号**：至少绑了一个身份（手机号 `+91XXXXXXXXXX`、邮箱、Google）。token 是 `v2.<userId>.<exp>.<sid>.<sig>`，`sid` 对应 `auth_sessions` 一行，登出 / 注销时吊销。
- 所有需要登录的接口两种 token 都认（`Authorization: Bearer …`）。游客升级或并入后，旧的 v1 token 作废。
- 一个身份只属于一个账号；一个账号每种身份最多一个（换绑会替换）。

## 登录方式

`GET /v1/auth/methods` → `{ phone, email, googleClientId, testMode }`，大厅据此决定显示哪些入口。

| 方式         | 需要的配置（wrangler secret / vars）                                                 |
| ------------ | ------------------------------------------------------------------------------------ |
| 手机号验证码 | `MSG91_AUTH_KEY`、`MSG91_TEMPLATE_ID`（模板需在印度 DLT 备案，变量 `##otp##`）       |
| 邮箱验证码   | `RESEND_API_KEY`、`EMAIL_FROM`（发件域名需在 Resend 验证）                           |
| Google       | `GOOGLE_CLIENT_ID`（Google Cloud 的 Web OAuth 客户端，授权来源加上大厅域名）         |
| 测试模式     | `OTP_TEST_MODE=true`：不发短信/邮件，验证码放在返回的 `devCode` 里。**生产不要开。** |

## 验证码

`POST /v1/auth/otp/send` `{ channel: "phone"|"email", target }`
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

`POST /v1/auth/logout`：吊销当前 v2 会话（其他设备不受影响）。游客 token 调用无效果。

## 个人中心

| 接口                                    | 说明                                                                                                                                                                                          |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /v1/me`                            | `{ userId, shortId, registered, registeredAt, createdAt, nickname, bio, avatar, lang, phone, email, google, balance, stars, status, ban }`。手机号/邮箱已打码。`ban` 见 moderation.md。       |
| `PUT /v1/me`                            | `{ nickname?, avatar?, lang?, bio? }`。签名最多 50 字符，空字符串 = 删除。昵称 2–20 字符（去掉控制字符和 `<>`）；头像只能是 accounts.ts 里 `AVATARS` 之一；语言 `en` / `hi`。返回新的 `/me`。 |
| `POST /v1/me/delete`                    | `{ confirm: "DELETE" }`。解绑所有身份（号码可重新注册）、清资料/收藏/最近玩过、吊销所有登录。剩余 Sun 作废；账本作为财务记录保留。                                                            |
| `GET /v1/me/favorites`                  | `{ items: [{ slug, at }] }`，最多 200 个                                                                                                                                                      |
| `PUT` / `DELETE /v1/me/favorites/:slug` | 收藏 / 取消                                                                                                                                                                                   |
| `GET /v1/me/history?limit=`             | 最近玩过 `{ items: [{ slug, plays, at }] }`                                                                                                                                                   |
| `POST /v1/me/history`                   | `{ slug }`，大厅点开游戏时记一次（每用户每分钟 60 次）                                                                                                                                        |
| `GET /v1/wallet/ledger?type=`           | 流水，可按类型筛选：`redeem`（Key 兑换记录）、`purchase`（充值记录）、`spend`、`bet`、`win`、`adjust`、`bonus`                                                                                |

## 错误码

`OTP_UNAVAILABLE`(503) 没配服务商或发送失败 · `OTP_INVALID`(400) · `OTP_EXPIRED`(410) · `IDENTITY_TAKEN`(409) · `ACCOUNT_DELETED`(403) · `GOOGLE_UNAVAILABLE`(503) · `GOOGLE_INVALID`(401) · `RATE_LIMITED`(429，带 `retryAfter`)

## 数据表（迁移 0006_accounts.sql）

`identities`、`profiles`、`otp_codes`（每天 cron 清理两天前的）、`auth_sessions`、`favorites`、`play_history`。不改 `users`、`ledger` 结构。
