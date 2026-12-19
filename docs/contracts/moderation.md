# 用户管理：禁用、拉黑、签名

迁移 `0009_moderation.sql`（依赖 0006 的 `profiles`）。代码在 `services/sun-api/src/moderation.ts`，后台页面 `apps/admin/src/pages/Users.tsx`。

## 两种封禁

| 处理 | 怎么设                                        | 到期                                            |
| ---- | --------------------------------------------- | ----------------------------------------------- |
| 禁用 | `POST /v1/admin/users/:id/ban {days, reason}` | 到期自动解除（请求时按需解除 + 每天 cron 批量） |
| 拉黑 | `POST /v1/admin/users/:id/ban {reason}`       | 永久，要后台手动解除                            |

数据：`users.status = 'banned'`，`ban_until` 非空 = 禁用、为空 = 拉黑；`ban_reason`、`banned_at`。处理记录在 `user_actions`（suspend / blacklist / unban / expire / clear_bio / clear_nickname）。管理员操作另记 `admin_audit`。

## 封禁的效果

账号变成只读：

- 还能登录（游客、手机号、邮箱、Google 都行），能 `GET` 余额、流水、`/v1/me`（里面的 `ban` 字段给出类型、到期时间、原因，大厅个人中心会显示）。
- 所有非 GET 请求（兑换 Key、`/spend`、对局、竞猜、改资料、好友互转等，只要挂在 `auth` 中间件下）返回 403 `ACCOUNT_BANNED`，带 `ban`。登出除外。
- 钱包 SQL 里原有的 `status = 'active'` 检查保留，作为第二道保险。

新加的玩家接口只要放进 `app.ts` 的 auth 路径列表，就自动受封禁限制。

## 签名

`PUT /v1/me {bio}`：最多 50 个字符（按 Unicode 字符数，emoji 算 1 个），去掉控制字符和 `<>`、合并空白；空字符串 = 删除。注销账号时清空。

后台 `POST /v1/admin/users/:id/clear {field: "bio" | "nickname", reason?}` 清除违规签名或昵称，原内容存进 `user_actions.detail`。

## 用户列表

`GET /v1/admin/users?q=&filter=&limit=&cursor=`，按注册时间倒序。

- `q`：完整用户 ID、8 位短号（个人中心显示的 UID）、手机号（10 位自动补 +91）、邮箱、昵称或签名里的文字。
- `filter`：`all`、`active`、`suspended`、`blacklisted`、`bio`（有签名的，方便审核）。
