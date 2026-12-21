# 钱包 API v1（sun-api）

- 主写：架构组　审核：引擎组
- 状态：v1，已实现（`services/sun-api`），`services/sun-api/test` 里每条约定都有测试
- 前端实现：`packages/sun-sdk` 的 `HttpWallet`（实现 `WalletBackend`）

## 0. 原则

1. **服务端说了算**。余额、Key、价格只存在服务端。前端只显示余额，从不自己加减。
2. **价格由服务端定**。扣费请求里只有「哪个游戏、哪个道具、第几关」，没有金额；多传的金额字段会被忽略。
3. **Key 不可伪造**。Key 是服务端生成的随机码（60 位随机），数据库只存哈希；不是服务端发的 Key 一律无效。
4. **账本只增不改**。每一笔加减都有一条流水，带该笔之后的余额。

## 1. 通用约定

- 地址：`<baseUrl>/v1/...`，请求和响应都是 JSON（`content-type: application/json`）。
- 玩家接口：`Authorization: Bearer <token>`，token 来自 `POST /v1/auth/guest`。
- 管理接口（`/v1/admin/*`）：`Authorization: Bearer <ADMIN_TOKEN>`。
- 金额单位是 Sun，都是整数。时间都是毫秒时间戳（UTC）。
- CORS：只允许 `ALLOWED_ORIGINS` 里配置的前端地址。

### 错误格式

```json
{ "error": "INSUFFICIENT", "message": "not enough Sun", "balance": 4999, "price": 5000 }
```

| `error`             | HTTP | 含义                                                                                     |
| ------------------- | ---- | ---------------------------------------------------------------------------------------- |
| `BAD_REQUEST`       | 400  | 参数不对                                                                                 |
| `UNAUTHORIZED`      | 401  | 没带 token、token 无效或过期。前端应重新登录后重试一次                                   |
| `FORBIDDEN`         | 403  | 账号被封禁（旧码，钱包 SQL 的第二道检查）                                                |
| `ACCOUNT_BANNED`    | 403  | 账号被禁用或拉黑，只读。附带 `ban: {kind: suspended\|blacklisted, until, reason, since}` |
| `NOT_FOUND`         | 404  | 路径或资源不存在                                                                         |
| `KEY_INVALID`       | 400  | Key 不存在、已作废、已过期，或格式不对（对外不区分，防止试探）                           |
| `KEY_USED`          | 409  | Key 已经被兑换过（不管是谁兑换的）                                                       |
| `RATE_LIMITED`      | 429  | 太频繁。带 `Retry-After` 头（秒）时可以按它提示玩家                                      |
| `INSUFFICIENT`      | 402  | 余额不足。附带 `balance`（当前余额）和 `price`（服务端价格）                             |
| `DAILY_LIMIT`       | 429  | 今天的消耗达到每日上限（配置项 `dailySpendCap`，默认 0 = 不限）。附带 `balance`、`price` |
| `ORDER_MISMATCH`    | 409  | 同一个 `clientOrderId` 被用来买了不一样的东西                                            |
| `SESSION_NOT_FOUND` | 404  | 对局不存在或不是这个玩家的                                                               |
| `SESSION_EXPIRED`   | 410  | 对局开始超过 6 小时，不能再结算                                                          |
| `ROUND_CONFLICT`    | 409  | 竞猜：对局已经往前走了（`seq` 过期）或已结束。重新 `GET /v1/rounds/current`              |
| `WAGER_DISABLED`    | 403  | 竞猜：总开关或该游戏被关闭                                                               |
| `WAGER_FUNDS`       | 402  | 竞猜：开了「只用非充值 Sun」，可押注余额不够。附带 `balance`、`wagerable`、`price`       |
| `WAGER_REGION`      | 451  | 竞猜：当前 IP 所在国家被屏蔽                                                             |
| `CONFIG`            | 500  | 服务端密钥没配好（部署问题）                                                             |
| `INTERNAL`          | 500  | 服务端错误                                                                               |

`HttpWallet` 目前只识别 `KEY_INVALID | KEY_USED | RATE_LIMITED | INSUFFICIENT`（以及 401），其他都归为 `UNKNOWN`，这样是兼容的。

## 2. 玩家接口

### `POST /v1/auth/guest`　游客登录（不需要 token）

```json
// 请求
{ "deviceId": "3f0e3a52-8a54-4a7e-9d43-0b9d5a1c7e10" }
// 响应
{ "token": "v1.u_….1769000000.xxxx", "userId": "u_…", "isNew": false, "expiresAt": 1769000000000 }
```

- `deviceId`：前端第一次打开时生成的随机串（推荐 `crypto.randomUUID()`），16 到 100 个字符，只能有 `A-Z a-z 0-9 _ . : -`。同一个 `deviceId` 永远对应同一个用户。
- `deviceId` 就是游客账号的「密码」：不要放进 URL、不要传给游戏 iframe。服务端只存它的哈希。
- token 有效期 30 天，过期后接口返回 401，重新调本接口即可。
- 玩家清掉浏览器数据会丢失游客账号（余额还在服务端，但找不回来）。以后加手机号/邮箱绑定时解决。

### `GET /v1/wallet`

```json
{
  "balance": 95000,
  "stars": 20,
  "vip": {
    "level": 3,
    "spent": 350000,
    "redeemBonusPct": 4,
    "playBonusPct": 10,
    "nextAt": 800000,
    "progress": 0.1
  }
}
```

`stars`：服务端按对局时长发的 Stars（默认每满 5 分钟 +10，每天最多 200，被判定可疑的对局不发）。

`vip`：VIP 等级，**只有注册账号有，游客为 `null`**。规则在 `packages/sun-vip`（服务端和大厅共用）：

- 10 级，按累计消耗定级：道具扣费（`spend`）+ 竞猜下注（`bet`），竞猜赢回的 Sun 不抵扣。好友互转、管理员调整不算。
- 门槛（Sun）：VIP1 0 / VIP2 3 万 / VIP3 10 万 / VIP4 50 万 / VIP5 200 万 / VIP6 500 万 / VIP7 1000 万 / VIP8 2000 万 / VIP9 5000 万 / VIP10 1 亿（封顶）。
- 在线游戏产出：自研游戏每局结算（`POST /v1/sessions/end`）按服务端计时，每满 5 分钟发 2500 Sun，每天最多 25000（`LIMITS_JSON` 的 `playSunEverySec` / `playSunPerStep` / `playSunDailyCap`，`playSunPerStep=0` 关闭）。VIP 按等级加成 0/5/10/20/30/50/100/200/300/500%（每档和每日上限一起放大），游客按基础值。可疑对局不发。记一笔 `bonus` 流水（`ref = play:<sessionId>`，`item = play`），结算返回 `sunEarned`。
- 等级越高产出越多：兑换 Game Key 时额外加赠 0/2/4/6/8/10/13/16/20/25%，单独记一笔 `bonus` 流水（`ref = vip:<兑换id>`，`item = vip`），Key 面额不变。`POST /v1/keys/redeem` 的返回多了 `vipBonus`、`vipLevel`，`balance` 已含加赠。

### `GET /v1/vip/levels?ids=u_a,u_b`　别人的等级（显示头像角标用）

```json
{ "levels": { "u_a": 7, "u_b": null } }
```

最多 100 个；游客、不存在的用户为 `null`（不显示等级）。

### `GET /v1/wallet/ledger?limit=20&cursor=`　玩家自己的流水

```json
{
  "items": [
    {
      "id": 12,
      "userId": "u_…",
      "type": "spend",
      "amount": -5000,
      "balanceAfter": 95000,
      "ref": "o_…",
      "gameId": "sun-runner",
      "item": "revive",
      "note": null,
      "createdAt": 1766081000000
    },
    {
      "id": 11,
      "userId": "u_…",
      "type": "redeem",
      "amount": 100000,
      "balanceAfter": 100000,
      "ref": "k_…",
      "gameId": null,
      "item": null,
      "note": "dramapx",
      "createdAt": 1766080000000
    }
  ],
  "nextCursor": null
}
```

按时间倒序。`type`：`redeem`（兑换 Key）、`spend`（游戏内消耗）、`adjust`（客服调账）、`bonus`（新用户欢迎奖励，默认关闭）、`purchase`（充值到账，`ref` 是支付订单号）。有下一页时把 `nextCursor` 原样传回 `cursor`。

### `POST /v1/keys/redeem`　兑换 Key

```json
// 请求
{ "code": "7K2M-9QXD-4T0H" }
// 响应
{ "redemptionId": "r_…", "credited": 100000, "balance": 195000 }
```

- 每个 Key 只能成功兑换一次，多人同时兑换同一个 Key 也只有一个人成功。
- 输入不区分大小写，空格和连字符可有可无；把 `0` 输成 `O`、把 `1` 输成 `I`/`L` 也认。
- 失败：`KEY_INVALID`、`KEY_USED`、`RATE_LIMITED`。
- 限频（默认值，可配置）：每个用户 10 分钟 10 次；每个用户 1 小时最多输错 5 次；同一 IP 另有上限。

### `GET /v1/prices?gameId=sun-runner`

```json
{
  "items": [
    { "item": "revive", "price": 5000 },
    { "item": "revive", "level": 9, "price": 8000 },
    { "item": "skip_level", "price": 10000 }
  ]
}
```

- 没有 `level` 的是该道具的默认价格；有 `level` 的只对那一关生效。查价顺序：先找该关卡，再找默认（就是 SDK 里的 `findPrice`）。
- 返回的是合并后的结果：该游戏自己的价格优先，没有的用全局默认价格。
- `item` 取值：`revive | skip_level | extra_moves | hint | reroll | shield`。`gameId` 是小写字母、数字、连字符，最长 40。
- 这里的价格只用来显示。真正扣多少以 `POST /v1/spend` 当时的服务端价格为准。

### `POST /v1/spend`　扣费

```json
// 请求
{ "gameId": "sun-runner", "item": "revive", "level": 3, "clientOrderId": "sun-runner-1766081000000-k3j9x2" }
// 响应
{ "orderId": "o_…", "ticket": "t1.o_….xxxx", "balance": 95000, "price": 5000 }
```

- `level` 可选，正整数。`clientOrderId`：8 到 100 个字符，只能有 `A-Z a-z 0-9 _ . : -`。
- **幂等**：同一个用户用同一个 `clientOrderId` 再请求，返回同一个 `orderId` 和 `ticket`，不会再扣，`balance` 是当前余额。所以网络超时后可以放心用原来的 `clientOrderId` 重试。
- 同一个 `clientOrderId` 换了 `gameId/item/level` 再请求：`ORDER_MISMATCH`。
- 余额不足：`INSUFFICIENT`，不产生订单和流水。并发请求不会把余额扣成负数。
- **按次数计价的道具**：有些游戏的道具一局里越买越贵（跑酷 `runner` 的 `revive`：第 1/2/3 次分别是 level 1/2/3 的价格）。这类道具的 `level` 由服务端自己数（该游戏最近一个未结算对局开始之后已经买了几次，再加 1），**不看客户端传的 `level`**。哪些道具这样算，在 `PUT /v1/admin/game-limits` 的 `countedItems` 里配置。响应里的 `price` 是实际扣的金额。
- `ticket` 是服务端签名的一次性凭证，前端不要解析，结算时原样带回。

### `POST /v1/sessions/start`

```json
// 请求
{ "gameId": "sun-runner" }
// 响应
{ "sessionId": "s_…" }
```

### `POST /v1/sessions/end`

```json
// 请求
{ "sessionId": "s_…", "score": 1500, "level": 3, "tickets": ["t1.o_….xxxx"] }
// 响应
{ "ok": true }
```

- `tickets`：本局用掉的所有 ticket（最多 50 个）。`score`、`level` 是非负整数。
- `ok: true`：对局正常。`ok: false`：对局被记录但判定为可疑（不发 Stars，以后做排行榜时也不计入）。可疑的原因：
  - ticket 签名不对、不是这个玩家的、不是这个游戏的、不是本局期间买的，或者已经在别的对局用过；
  - 分数超过「基础值 + 每秒上限 × 服务端计时的对局时长」，或关卡超过上限（每个游戏可单独配置）。
- 同一局重复结算只有第一次生效，之后返回同样的结果。
- 前端不需要因为 `ok: false` 做任何提示。

## 2.5 竞猜对局（Patang Hi-Lo `hilo`、Rickshaw Rally `rally`、Mithai Box `mines`、Gulal Drop `drop`）

**结果只在服务端产生。** 规则是 `packages/sun-rounds` 里的纯函数（服务端和本地假钱包共用同一份），随机数用 Workers 的 `crypto.getRandomValues`。客户端只能说「押多少、猜什么」，拿到的是规则给出的公开视图。

| 接口                                    | 说明                                                                                                                                                                                                                                                                                   |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /v1/rounds/config?gameId=`         | `{info}`：押注范围、快捷押注额、返奖率、每日上限和今日用量、`wagerable`（可押注余额）、`regionBlocked`、`minAge`、`cashOut:false`、`transferable:false`                                                                                                                                |
| `GET /v1/rounds/current?gameId=`        | `{round}`：这个游戏没结束的那一局，没有为 `null`                                                                                                                                                                                                                                       |
| `POST /v1/rounds/start`                 | `{gameId, clientRoundId, params}` → `{round}`。按 `clientRoundId` 幂等；已有没结束的局时返回那一局（`resumed: true`，不扣钱）                                                                                                                                                          |
| `POST /v1/rounds/act`                   | `{gameId, roundId, actionId, seq, action}` → `{round}`。按 `actionId` 幂等；`seq` 必须等于当前步数，否则 `ROUND_CONFLICT`                                                                                                                                                              |
| `GET/PUT /v1/admin/wager-games/:gameId` | 读/改单个游戏的覆盖项 `{enabled?, minStake?, maxStake?, stakes?, rtpBps?, maxPayout?, lucky?}`。`rtpBps` 只能在 5000–9900（返奖率不能 ≥ 100%）。`lucky` 是幸运加倍表 `[[倍数, 万分比概率], …]`（倍数 2–100，概率合计 ≤ 5000），基础赔率按加倍期望自动调低，总返奖率不变；`[]` 关掉加倍 |

`round`：`{roundId, gameId, seq, status: "open"|"settled", stake, payout, state, balance, resumed?}`。`state` 的格式见 `packages/sun-rounds/src/hilo.ts`、`rally.ts`、`mines.ts`、`drop.ts`。`mines` 的辣椒位置只在对局结束后随 `state.mines` 下发；`drop` 在 `start` 里一次结算（`status` 直接是 `settled`）。

**Max 版**：每款竞猜游戏另有 `<gameId>-max`（`hilo-max`、`rally-max`、`mines-max`、`drop-max`），规则和赔率与基础版相同，默认押注上下限、快捷押注额和单局最高派奖翻倍。它是独立的 gameId：后台 `/v1/admin/wager-games/hilo-max` 单独配置和开关，对局也分开；每日输额上限按用户合计，不分版本。

- **Hi-Lo**：`params {stake}`（开局扣）。`action` 是 `{type:"guess", guess:"hi"|"lo"}`、`{type:"skip"}`（每局一次）、`{type:"cashout"}`（至少猜对一次后）。倍数 = 返奖率 ÷ 猜中概率，向下取整，任何策略的期望回报都低于押注。
- **Rally**：`params {}`（开局不扣钱，返回 4 辆车的权重和全部赔率）。`action` 是 `{type:"bet", bets:[{kind:"win"|"place"|"exacta", a, b?, stake}]}`，最多 4 注、合计不超过 `maxStake`；名次在这一步按权重抽出并立即结算。
- 押注、派奖、写账本、推进对局在同一个 D1 事务里；流水类型 `bet`（负数）和 `win`（正数），`ref` 为 `<roundId>:<seq>`。
- **Sun 只进不出**：没有任何提现、兑换现金、转给别人的接口，赢得的 Sun 也一样。

服务端配置（`LIMITS_JSON` 里的字段，和环境变量）：

| 配置                               | 默认      | 说明                                                                                                                 |
| ---------------------------------- | --------- | -------------------------------------------------------------------------------------------------------------------- |
| `wagerEnabled`                     | `1`       | 竞猜总开关。关掉后不能开新局、不能新押注；已经押下的局可以收尾                                                       |
| `wagerDailyLossCap`                | `0`       | 每人每天净亏损上限（把这次押注当作全输来算）。0 = 不限                                                               |
| `wagerDailyStakeCap`               | `0`       | 每人每天押注总额上限。0 = 不限                                                                                       |
| `wagerMinAge`                      | `18`      | 游戏里年龄确认的门槛。0 = 不显示                                                                                     |
| `wagerFreeSunOnly`                 | `0`（关） | 1 = 竞猜只能用非充值来源的 Sun。可押注余额 = 余额 − max(0, 累计充值 − 累计道具消费)（道具先花充值的）                |
| 环境变量 `WAGER_BLOCKED_COUNTRIES` | 空        | 逗号分隔的国家代码（如 `IN`），这些国家的 IP 不能开局/新押注。按 Cloudflare 的 `request.cf.country` 判断，VPN 可绕过 |
| `roundPerUser`                     | `120`     | 每用户每分钟竞猜请求数                                                                                               |

> **法律风险（需要律师确认）**：印度对真钱博彩限制很严，2025 年的在线游戏法把「用钱买的虚拟币」押注也视为 money game。只要 Sun 可以充值购买，竞猜就可能被认定为被禁止的形式。上线前请律师确认，再决定打开 `wagerFreeSunOnly`、`WAGER_BLOCKED_COUNTRIES`，或者关掉 `wagerEnabled`。

## 2.6 充值支付

对接细节、渠道选择、需要准备的密钥见 `docs/integration/payments.md`。

**默认关闭**：sun-api 设 `PAY_ENABLED=true` 才开放，关闭时档位为空、下单返回 `PAY_UNAVAILABLE`、回调 404。

- `GET /v1/pay/packages` → `{ testMode, methods: [{ id, currency, minMinor, available }], packages: [{ id, inr, usd, sun, bonus, firstOnly, best, available }] }`。所有支付方式都列出，没配密钥的 `available: false`（充值页显示灰色）。`method.id`：`upi`、`card`、`google_pay`、`apple_pay`、`paypal`、`crypto`、`test`（仅测试模式）。
- `POST /v1/pay/orders` `{ packageId, method, clientOrderId }` → `{ orderId, status, amount, currency, sun, checkoutUrl }`。前端跳到 `checkoutUrl` 付款。金额和 Sun 由服务端按档位决定；按 `(用户, clientOrderId)` 幂等。付款后跳回请求 `Origin`（必须在 `ALLOWED_ORIGINS` 里）的 `/recharge?order=<orderId>&pay=return|cancel`。
- `GET /v1/pay/orders/:id` → 订单状态（`created`/`paid`/`failed`/`expired`/`refunded`）和当前 `balance`。未付款时服务器会向支付平台核对一次。
- `POST /v1/pay/webhooks/:provider`（`stripe`/`razorpay`/`paypal`/`nowpayments`/`mock`）：支付平台回调，不用 token，靠各家签名；签名不对 400。
- 错误：`PAY_UNAVAILABLE`（支付方式没开、档位太小、首充已用）、`PAY_PROVIDER`（支付平台出错，502）。
- 管理：`GET /v1/admin/pay/orders?status=&userId=&limit=`。

## 3. 管理接口（运营后台 `apps/admin` 用）

全部需要管理员 token；所有写操作都记审计日志（`admin_audit` 表）。

| 接口                                          | 说明                                                                                                                                                                                                                                                                                       |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `POST /v1/admin/keys/batch`                   | 生成一批 Key。请求 `{count, amount, source, note?, expiresAt?}`，`count` 最多 2000。响应 `{batchId, amount, source, expiresAt, count, keys:[…]}`。加 `?format=csv` 直接返回 CSV（列：`code,amount,batch_id,source,expires_at`）。**明文 Key 只在这次响应里出现，之后查不到，请立刻保存。** |
| `GET /v1/admin/keys/batches`                  | 批次列表，带每批已兑换的数量和金额                                                                                                                                                                                                                                                         |
| `POST /v1/admin/keys/batches/:id/revoke`      | 作废一批里还没兑换的 Key（已兑换的不受影响）                                                                                                                                                                                                                                               |
| `POST /v1/admin/keys/lookup`                  | `{code}` → 这个 Key 的面额、批次、是否已兑换、谁兑换的（客服用）                                                                                                                                                                                                                           |
| `POST /v1/admin/keys/import`                  | 导入旧 Key 清单：`{source, note?, keys:[{code, amount}]}`。见第 4 节                                                                                                                                                                                                                       |
| `GET /v1/admin/ledger?userId=&limit=&cursor=` | 流水，按时间倒序；不传 `userId` 是全部用户                                                                                                                                                                                                                                                 |
| `GET /v1/admin/users/:id`                     | 用户余额、Stars、状态                                                                                                                                                                                                                                                                      |
| `POST /v1/admin/users/:id/adjust`             | 人工调账 `{amount, reason}`，`amount` 可正可负，写一条 `adjust` 流水；不能减成负数                                                                                                                                                                                                         |
| `GET /v1/admin/users?q=&filter=&cursor=`      | 用户列表（见 docs/contracts/moderation.md）。`q` 搜 ID、短号、手机、邮箱、昵称/签名；`filter` = all/active/suspended/blacklisted/bio                                                                                                                                                       |
| `GET /v1/admin/users/:id/detail`              | 用户详情 + 处理记录                                                                                                                                                                                                                                                                        |
| `POST /v1/admin/users/:id/ban`                | `{days?, reason}`：带 `days`（1–3650）= 禁用 N 天，到期自动解除；不带 = 拉黑（永久）                                                                                                                                                                                                       |
| `POST /v1/admin/users/:id/unban`              | `{reason?}`                                                                                                                                                                                                                                                                                |
| `POST /v1/admin/users/:id/clear`              | `{field: "bio" \| "nickname", reason?}` 清除违规签名/昵称，原内容记进处理记录                                                                                                                                                                                                              |
| `POST /v1/admin/users/:id/status`             | 旧接口，保留兼容：`{status: "active" \| "banned"}`，banned = 拉黑                                                                                                                                                                                                                          |
| `GET /v1/admin/prices`                        | 全部价格（`gameId` 为 `*` 的是全局默认）                                                                                                                                                                                                                                                   |
| `PUT /v1/admin/prices`                        | 整体替换一个游戏的价格表：`{gameId?, items:[{item, level?, price}]}`；不传 `gameId` 或传 `*` 是全局默认                                                                                                                                                                                    |
| `PUT /v1/admin/game-limits`                   | 某个游戏的分数合理性上限：`{gameId, maxScorePerSec, maxScoreBase?, maxLevel, countedItems?}`；`countedItems` 是按次数计价的道具名数组，不传则保持原值                                                                                                                                      |
| `GET /v1/admin/sessions/flagged`              | 最近被判定为可疑的对局                                                                                                                                                                                                                                                                     |
| `GET /v1/admin/stats?days=14`                 | 看板数据：每日兑换量/消耗量、按游戏和道具的消耗分布、总览（按印度时间分天）                                                                                                                                                                                                                |

## 3.5 合作方接口（短剧站服务器用）

短剧站的服务器用自己的密钥按需领 Key，完整说明和示例代码见 [`docs/integration/dramapx-keys.md`](../integration/dramapx-keys.md)。

- 鉴权：`Authorization: Bearer <partnerId>.<secret>`。合作方在服务端环境变量 `PARTNERS_JSON` 里配置（密钥、允许的面额、每日上限、Key 有效天数）。合作方密钥不能调用玩家接口和管理接口。
- `POST /v1/partner/keys/issue`：`{requestId, amount, userRef?}` → `{code, amount, requestId, expiresAt, redeemed}`。按 `requestId` 幂等，重试返回同一个 Key。
- `GET /v1/partner/keys/status?requestId=` → `{requestId, amount, expiresAt, redeemed, redeemedAt}`。
- 通过接口发的 Key 在后台「Key 批次」里按「合作方 + 日期 + 面额」归成一批，能看到发放和兑换进度。

## 4. Key

- 新 Key 形如 `7K2M-9QXD-4T0H`：三组共 12 位 Crockford Base32（去掉了容易看错的 `I L O U`），共 60 位随机。配合兑换限频，猜中一个的概率可以忽略。
- 服务端只存 `HMAC-SHA256(KEY_PEPPER, 规范化后的 Key)`，数据库泄露也还原不出 Key。
- **旧 Key（`KH100-XXXX` / `KH200-XXXX`）**：旧格式的校验位任何人都能算出来，所以**默认完全不认**。如果确实已经发出去一批需要兑付：
  1. 用 `POST /v1/admin/keys/import` 导入「已经发出去的清单」（每个 Key 和它的面额）；
  2. 把环境变量 `LEGACY_KEYS_ENABLED` 设为 `"true"`。

  之后只有清单里的旧 Key 能兑换，每个仍然只能用一次。旧 Key 只有 4 位随机，有被猜中的风险（靠限频兜底），建议兑付期结束后把开关关掉。

## 5. 和现有 khelo24 代码的对应关系（迁移时看）

现有代码在分支 `khelo24-original`。

| 现在（浏览器里）                                                                   | 以后                                                                                                                               |
| ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `lib/store.ts`：余额、流水存 localStorage（`getBalance / addSun / spendSun`）      | 余额只从 `GET /v1/wallet` 读，流水从 `GET /v1/wallet/ledger` 读。前端不再有 `addSun`                                               |
| `lib/backend.ts` 的 `AuthBackend.signIn('guest')` → `{user, isNew, token}`         | `POST /v1/auth/guest` → `{token, userId, isNew}`，可以直接包成 `AuthBackend`。昵称、头像、收藏、历史这些不涉及钱的资料继续留在前端 |
| `signIn('phone' / 'email')`                                                        | v1 还没有。需要短信/邮件验证码服务商，等确定后加 `POST /v1/auth/otp/*`，并支持把游客账号绑定上去                                   |
| 注册送 5,000 Sun（`WELCOME_BONUS`）                                                | 服务端配置项 `welcomeBonus`，**默认 0**。游客账号换个 deviceId 就是新号，开了就能无限刷；建议等有手机号登录后只对验证过的账号发    |
| `KH100-XXXX` / `KH200-XXXX` 前端校验（最后一位由前三位算出，等于固定值，谁都能造） | `POST /v1/keys/redeem`，前端不做任何校验。旧 Key 见第 4 节                                                                         |
| 游戏通过 `khelo24:spend` 自报 `sun` 数额                                           | 大厅调 `POST /v1/spend`，只传道具名                                                                                                |
| `ItemBar` 里的复活卡                                                               | `item: "revive"`                                                                                                                   |
| `ItemBar` 里的双倍阳光卡、24 小时黄金 VIP（限时生效，状态存 localStorage）         | v1 的道具表里没有。限时道具需要服务端记「生效到什么时候」，等玩法组在 economy.md 里定下来再加接口                                  |
| `app/api/payment/*` 模拟充值（网关失败也加余额）                                   | 充值走 `/v1/pay/*`（见 2.6 节），只有支付平台回调验签通过才入账                                                                    |
| 流水类型 `bet` / `win`（用 Sun 下注、赢 Sun）                                      | 只用于竞猜对局（2.5 节）：输赢由服务端规则和服务端随机数决定，前端不能报输赢。合规风险见 2.5 节                                    |
| `play_seconds` / `play_stars` 存 localStorage                                      | 服务端按对局时长发 Stars，从 `GET /v1/wallet` 读                                                                                   |

## 6. 版本

不兼容的改动才会出 `/v2`。新增可选字段、新增接口、新增错误码不算不兼容，前端遇到不认识的字段应忽略，遇到不认识的错误码按一般错误处理。
