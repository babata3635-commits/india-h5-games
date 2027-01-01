# services/sun-api（架构组）

阳光(Sun) 服务：Cloudflare Workers + [Hono](https://hono.dev)（MIT）+ D1。
负责游客登录、钱包账本、Key 生成与核销、游戏内扣费、对局记录和防作弊、运营后台接口。

接口约定见 [`docs/contracts/wallet-api.md`](../../docs/contracts/wallet-api.md)。前端通过 `@khelo/sun-sdk` 的 `HttpWallet` 调用。

## 本地运行

```bash
cd services/sun-api
cp .dev.vars.example .dev.vars     # 本地用的密钥
pnpm db:migrate:local              # 建表（本地 D1，存在 .wrangler/ 里）
pnpm dev                           # http://127.0.0.1:8787
pnpm smoke                         # 另开一个终端：登录 → 兑换 Key → 扣费 → 结算 → 查流水
```

让演示宿主页连本地服务：在 `apps/host-demo/.env.local` 里写 `NEXT_PUBLIC_SUN_API=http://127.0.0.1:8787`。

## 测试

```bash
pnpm test        # 在本地 D1（workerd）里真跑 SQL，不是 mock
```

覆盖：幂等扣费、并发扣费不超扣、Key 重复/并发兑换、伪造 Key、余额不足、ticket 一次性、分数上限、限频、管理接口鉴权，以及用 `HttpWallet` 打一遍完整流程（`test/sdk-contract.test.ts`）。

## 部署（需要 Cloudflare 账号）

```bash
wrangler d1 create sun-db                    # 把输出的 database_id 填进 wrangler.jsonc
pnpm db:migrate:remote
wrangler secret put TOKEN_SECRET             # 随机串，≥32 字符：openssl rand -base64 48
wrangler secret put KEY_PEPPER               # 随机串，≥32 字符
wrangler secret put ADMIN_TOKEN              # 随机串，≥24 字符，运营后台登录用
pnpm deploy
```

- 给短剧站开发 Key 接口：`wrangler secret put PARTNERS_JSON`，内容形如 `{"dramapx":{"secret":"≥32 位随机串","amounts":[50000,100000],"dailyCap":5000,"keyTtlDays":90}}`。对接文档见 `docs/integration/dramapx-keys.md`。
- `ALLOWED_ORIGINS`（wrangler.jsonc 的 vars）：大厅和运营后台的地址，逗号分隔。
- **`KEY_PEPPER` 发过 Key 之后不能再换**，否则已经发出去的 Key 全部失效。请另外备份。
- `TOKEN_SECRET` 可以换，换了之后所有玩家重新登录一次（自动），没用掉的 ticket 失效。
- 三个密钥任何一个没配或太短，服务会拒绝所有请求（返回 `CONFIG`）。

## 注册登录（ID + 密码 / 手机号 / WhatsApp / 邮箱 / Google）

接口和规则见 `docs/contracts/account-api.md`。"随机 ID + 密码"不需要任何配置；其他方式没配密钥时不显示。

```bash
wrangler secret put MSG91_AUTH_KEY      # 手机号验证码（MSG91），另加 MSG91_TEMPLATE_ID（DLT 备案过的 OTP 模板）
wrangler secret put MSG91_TEMPLATE_ID
wrangler secret put RESEND_API_KEY      # 邮箱验证码（Resend）。发件人 EMAIL_FROM 在 wrangler.jsonc（login@sunqq.app），不要再设成 secret
wrangler secret put WHATSAPP_TOKEN      # WhatsApp 验证码（Meta Cloud API 永久令牌），另加 WHATSAPP_PHONE_NUMBER_ID
wrangler secret put WHATSAPP_PHONE_NUMBER_ID
wrangler secret put GOOGLE_CLIENT_ID    # Google 登录（Web OAuth 客户端 id）
```

预览 / 本地可以设 `OTP_TEST_MODE=true`：不发短信邮件，验证码直接显示在登录窗口里。生产不要设。

## 写入玩法组的价格表

```bash
ADMIN_TOKEN=... node scripts/apply-economy.mjs https://<sun-api 地址>
```

把 `content/economy/prices.json` 里的全局默认价、每个游戏的价格和分数上限写进服务，可以重复执行。

## 怎么保证不出错账

- `users.balance` 有 `CHECK (balance >= 0)`；余额和账本在同一个 D1 事务（`db.batch`）里改。
- 扣费是「带条件的一条 INSERT」：只有余额够才建订单，后面的扣余额、写账本都以订单存在为前提。D1 是单写者，事务串行执行，所以并发请求不会超扣。
- `orders (user_id, client_order_id)` 唯一，重复请求返回原订单。
- Key 兑换是「带条件的一条 UPDATE」：只有没被兑换过的 Key 才会命中，后面的加余额、写账本以它为前提。
- `ledger` 表有触发器，禁止 UPDATE 和 DELETE；`(type, ref)` 唯一，同一个 Key/订单不可能记两笔。
- 任何时候都应该有：`SUM(users.balance) = SUM(ledger.amount)`（测试里有这条）。

## 防作弊

| 风险                 | 做法                                                                          |
| -------------------- | ----------------------------------------------------------------------------- |
| 改浏览器里的余额     | 余额不在浏览器里                                                              |
| 伪造 Key             | 60 位随机码 + 服务端只认自己发的；数据库只存哈希                              |
| 暴力猜 Key           | 兑换限频（每用户、每 IP，尝试次数和失败次数分开算）                           |
| 游戏自报价格         | 请求里没有金额，价格查服务端价格表                                            |
| 重放扣费/重复点击    | `clientOrderId` 幂等                                                          |
| 伪造/重复使用 ticket | HMAC 签名，绑定用户；结算时在数据库里一次性核销，还要求同一游戏、本局期间购买 |
| 刷分                 | 分数 ≤ 基础值 + 每秒上限 × 服务端计时时长；关卡上限；可疑对局打标记           |
| 刷 Stars             | 按服务端计时发放，每日上限，可疑对局不发                                      |
| 管理接口被调用       | 管理员 token，固定时间比较；猜错限频；写操作有审计日志                        |

限频分两种（`src/ratelimit.ts`）：登录、验证码、兑换、转账、猜密码这些要算准的用 `enforce`，计数记在 D1 的 `rate_limits`；打开记录、埋点、开局、列表这些量大、只为防刷的用 `burst`，计数放在 Cloudflare 的限频器（`wrangler.jsonc` 的 `ratelimits`，按机房近似计数），不写数据库。

限频的默认值在 `src/env.ts` 的 `DEFAULT_LIMITS`，可以用环境变量 `LIMITS_JSON` 覆盖，例如 `{"redeemPerUser":20}`。印度运营商大量用户共用出口 IP，所以按 IP 的限制设得比较宽。

## 目录

```
migrations/      D1 表结构
src/app.ts       路由和参数校验
src/wallet.ts    登录、兑换、扣费、调账（所有改余额的地方）
src/sessions.ts  对局开始/结算、ticket 核销、分数检查、Stars
src/prices.ts    价格表
src/keys-admin.ts  Key 批次生成、旧 Key 导入、作废、查询
src/partner.ts   合作方（短剧站）按需领 Key
src/stats.ts     看板统计
src/crypto.ts    token、ticket、Key 的生成与校验
src/ratelimit.ts 限频
```
