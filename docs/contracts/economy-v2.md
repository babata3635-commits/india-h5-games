# 经营核心 v2：阳光桶、钱包、开局费、经验军衔

- 主写：经营核心线程（分支 `claude/project-thread-1el0na`）　使用方：首页组、任务大厅组、记录榜组、各游戏
- 状态：**草案，接口形状已定**；实现随本分支的 PR 上线（迁移 `0026_economy_v2.sql`）。字段只增不改，上线前有变动会在本文件"变更记录"里写。
- 用户 2026-12-22 定的规则见文末"规则来源"。

## 0. 一图看懂

| 钱袋                | 来源                                                   | 上限                             | 用途                                 | 能否送好友         |
| ------------------- | ------------------------------------------------------ | -------------------------------- | ------------------------------------ | ------------------ |
| **阳光桶** `bucket` | 自动恢复（每分钟 +100，离线也恢复）                    | 3 万起，随军衔变大（最高 10 万） | **只能付开局费**                     | 不能               |
| **钱包** `balance`  | Key 兑换、奖励（注册/每日登录/任务）、竞猜赢、好友赠送 | 无                               | 开局费（桶不够时补）、道具、竞猜下注 | 能（只有桶不能送） |

- 开局费 5000：**先扣桶，桶不够的部分扣钱包**。道具和竞猜下注只扣钱包，价格不变。
- 竞猜游戏（`hilo`、`rally`、`mines`、`drop` 及其 `-max`）**不收开局费**。
- **好友对战不收开局费、不给经验、不记成绩**（用户 2026-12-22 定）。收费和给经验是两个独立开关（`partyFee`、`partyXp`，默认都关）。
- 每个账号（含游客）前 3 局免费。开局后 15 秒内可退还（加载失败、误点）。
- 所有数值都在后台「经营参数」（settings key `economy`）里改，下面写的是默认值。

## 1. `GET /v1/wallet`（扩展，旧字段都保留）

```jsonc
{
  "balance": 128000, // 钱包，和以前同义；全部可以送好友（受互转限额约束）
  "stars": 12, // 旧字段，保留
  "bucket": {
    "amount": 24300, // 现在桶里有多少（服务端已按时间算好）
    "cap": 30000, // 该玩家的上限（随军衔）
    "perMin": 100,
    "fullAt": 1798000000000, // 预计装满的时间（ms）；已满为 null
    "serverNow": 1797999000000, // 服务端当前时间。前端用它和 perMin 自己走秒，不要每秒请求
  },
  "play": { "fee": 5000, "freeLeft": 2, "refundSec": 15 },
  "daily": { "amount": 10000, "claimable": true, "nextAt": 1798050600000 }, // 游客 claimable 恒为 false
  "vip": {
    // 军衔。字段名沿用 vip；游客为 null（游客也攒经验，注册后直接显示）
    "level": 3, // 1..10
    "xp": 1450,
    "nextAt": 3000, // 下一级需要的累计经验；满级 null
    "progress": 0.225, // 本级到下一级 0..1
    "bucketCap": 35000,
    "redeemBonusPct": 4, // Key 兑换加赠，保留
    "playBonusPct": 0, // 已取消的在线产出加成，恒为 0，只为兼容旧前端
    "spent": 0, // 已废弃，恒为 0
  },
}
```

前端显示桶：`shown = min(cap, amount + floor((Date.now() - 收到响应的本地时间) / 60000 * perMin))`。任何扣费/开局接口的响应里都带最新 `bucket` 和 `balance`，收到就覆盖。

军衔名称和门槛在 `packages/sun-vip`（`RANKS`：`key`、`en`、`hi`、`minXp`、`bucketBonus`）：

| 级  | key      | en       | hi       | 累计经验 | 桶上限 |
| --- | -------- | -------- | -------- | -------- | ------ |
| 1   | soldier  | Soldier  | सिपाही   | 0        | 3 万   |
| 2   | guard    | Guard    | रक्षक     | 300      | 3.2 万 |
| 3   | knight   | Knight   | अश्वारोही | 1,000    | 3.5 万 |
| 4   | warrior  | Warrior  | योद्धा    | 3,000    | 4 万   |
| 5   | champion | Champion | वीर      | 8,000    | 4.5 万 |
| 6   | general  | General  | सेनापति   | 20,000   | 5 万   |
| 7   | noble    | Noble    | सरदार    | 50,000   | 6 万   |
| 8   | lord     | Lord     | किलेदार   | 120,000  | 7 万   |
| 9   | king     | King     | राजा     | 300,000  | 8 万   |
| 10  | emperor  | Emperor  | सम्राट    | 600,000  | 10 万  |

`GET /v1/vip/levels?ids=` 不变（返回等级数字）。好友列表、资料卡里的 `level` 含义改为军衔等级。

## 2. 开局

### `POST /v1/play/start`

请求 `{ "gameId": "jet", "clientPlayId": "jet-1797999000-ab12cd", "level": 3 }`（`level` 可省；`clientPlayId` 格式同 `clientOrderId`，同一个 id 重发返回同一局，不重复扣）。

```jsonc
{
  "playId": "p_…",
  "fee": 5000,            // 本局应收；免费局为 0
  "free": false,          // 是否用掉了一次免费局
  "fromBucket": 5000,
  "fromWallet": 0,
  "balance": 128000,
  "bucket": { … },        // 同 /v1/wallet
  "freeLeft": 0,
  "refundUntil": 1797999015000,
  "xp": { "earned": 50, "total": 1500, "level": 3, "leveledUp": false }
}
```

好友对战：请求多带 `"party": "<房间码>"`。服务端核对该房间存在且玩家在房间里，通过后 `fee = 0`、`xp.earned = 0`，响应带 `"party": true`；核对不过按普通局收费。

错误：`INSUFFICIENT`（响应里和 `error` 平级带 `fee`、`bucket`、`balance`、`nextPlayAt`；`nextPlayAt` = 只靠桶恢复到够开一局的时间）；`BAD_REQUEST`（竞猜游戏或未知 `gameId` 不能开局）；`FORBIDDEN`（封禁）。

### `POST /v1/play/refund`　`{ "playId" }`

开局后 `refundSec` 秒内、还没结束的局：原路退回（桶的退桶、钱包的退钱包、免费局退免费次数），并收回开局给的经验。返回 `{ refunded: true, balance, bucket, freeLeft }`；超时或已结束返回 `{ refunded: false }`。每人每天最多 20 次，超过也返回 `false`。

### `POST /v1/play/end`

请求 `{ "playId", "score": 15200, "level": 3, "cleared": true }`（`cleared` 可省：过关/打赢为 true；`timeMs` 可省：获胜用时毫秒，只有比最快用时的游戏报，见 `records.md`）。同一局只生效第一次。

```jsonc
{
  "ok": true, // false = 分数/关卡超出该游戏上限（game_limits），不记成绩、不给经验
  "best": { "score": 15200, "level": 3, "time": null, "newBest": true }, // 该玩家这款游戏的最好成绩（记录榜的数据来源）
  "xp": {
    "earned": 300,
    "total": 1800,
    "level": 3,
    "leveledUp": false,
    "parts": { "finish": 50, "record": 50, "firstOfDay": 200 },
  },
}
```

- 玩不满 15 秒（`minPlaySec`）的局不给"玩完一局"经验，照常返回 `ok: true`，界面不用提示。
- 成绩存 `game_bests(user_id, game_id, best_score, best_level, plays, updated_at)`。记录榜接口（第 5 批）会读这张表，本批不提供榜单接口。

### 经验规则（默认值）

| 来源                                               | 经验                                   |
| -------------------------------------------------- | -------------------------------------- |
| 花掉的阳光：开局费（桶和钱包都算）、道具、竞猜下注 | 每 1000 得 10（`xpPer1000`），不设上限 |
| 玩完一局（≥15 秒）                                 | +50（`xpFinish`）                      |
| 过新关或破个人纪录                                 | +50（`xpRecord`）                      |
| 每天第一局（印度时间）                             | +200（`xpFirstDaily`）                 |

`POST /v1/spend` 和竞猜 `rounds` 的成功响应新增可选字段 `xp: { earned, total, level, leveledUp }`。

## 3. 奖励

- 注册奖励默认改为 50,000（`bonus.register`），游客首启 10,000 不变。两者都进钱包。
- **每日登录** `POST /v1/daily/claim`（只给注册账号）：`{ granted: true, amount: 10000, balance, nextAt }` 或 `{ granted: false, reason: "already" | "guest" | "disabled", nextAt }`。印度时间 0 点刷新。是否可领看 `/v1/wallet` 的 `daily`。
- 任务大厅以后的奖励（看视频、邀请）发放时走同一个内部函数 `grantReward()`（`services/sun-api/src/economy.ts`），它负责幂等和写流水。任务大厅组不要自己写 `UPDATE users SET balance`。
- 已取消：在线时长产出（`sessions/end` 的 `sunEarned` 恒为 0，字段保留）。

## 4. 好友赠送

- 用户 2026-12-22 定：钱包里的阳光都能送好友（奖励得来的、竞猜赢的也能）；**阳光桶不能送**。`GET /v1/friends` 的 `transfer.transferable` 含义不变。
- 新增门槛（防小号领奖励再转走）：转出方账号满 7 天（`transfers.accountMinHours` 默认改为 168）且玩满 20 局（`transfers.minPlays`）。不满足返回已有的 `TRANSFER_TOO_SOON`，玩的局数不够时响应带 `reason: "plays"`、`plays`、`minPlays`。

## 5. SDK（游戏 ↔ 大厅）

新增请求 `khelo24:play`（带 `id`，有响应），协议版本 `v` 不变：

| 方向        | type   | payload                                 | 超时            |
| ----------- | ------ | --------------------------------------- | --------------- |
| 游戏 → 大厅 | `play` | `{ op: "start", clientPlayId, level? }` | 60 秒（含弹窗） |
| 游戏 → 大厅 | `play` | `{ op: "end", score, level, cleared? }` | 10 秒           |

- 游戏端：`const r = await SunSDK.startPlay({ level })` → `{ ok: true, fee, free }` 或 `{ ok: false, reason: 'insufficient' | 'cancelled' | 'error' }`；**`ok` 为 true 才能开始这一局**。结束时 `SunSDK.endPlay({ score, level, cleared })`（现有 `gameOver` 会自动调用它，游戏不用改结束逻辑）。
- 每个游戏在"开始一局"的地方调用一次：有关卡的游戏每进一关（含失败重开）一次；无尽类每开一局一次；好友对战也调用（SDK 自动带上房间码，不收费）。
- 余额不够时大厅弹"阳光不够"面板（显示桶多久恢复够、去任务大厅、兑换 Key），游戏只需处理 `ok: false` 回到菜单。免费局和桶够付时不弹确认框，直接开始。
- 大厅在游戏页卸载、且距开局不到 15 秒时自动调 `play/refund`。
- `init` 的结果新增 `play: { fee, freeLeft }`，游戏可在开始按钮上显示"☀5,000"或"Free"。`balance` 仍是钱包余额（不含桶）。
- 旧游戏包（没调 `startPlay`）照常能玩、不收费。
- 自研游戏统一用 `games/_kit/src/sdk.ts` 的 `payEntry(scene, { level })`：在 `GameScene.create()` 开头调一次，场景停住等扣费，成功继续，Sun 不够回 `Menu`（大厅弹提示），网络出错放行。已接 18 款：bagh、bazaar、bhoot、blocks、carrom、chakka、cricket、diya、goti、jet、jod、kancha、match3、qila、rang、runner、sadak、shaadi（shaadi 的合成棋盘每次打开游戏收一次，练习对决每场一次）。新游戏照这个接。
- 游戏里的好友对战场景**不调** `payEntry`，所以不收费、不给经验。后台的 `partyFee` / `partyXp` 打开后，只有带了 `party` 房间码调 `startPlay` 的游戏才生效，目前没有游戏这样接，要用得先改游戏。
- Carrom、Goti 读档续玩不再收费。

大厅侧事件（首页组用）：`window` 事件 `sun:wallet`，`detail` 为最新的 `/v1/wallet` 响应；`lib/sun-wallet.ts` 导出 `getWalletSnapshot()` 和 `bucketNow(snapshot)`。现有 `sun:balance` 事件保留。

## 6. 管理接口

- `GET /v1/admin/settings` 多一个键 `economy`；`PUT /v1/admin/settings/economy` 修改。字段和默认值：

```jsonc
{
  "playFee": 5000,
  "freeRounds": 3,
  "refundSec": 15,
  "minPlaySec": 15,
  "bucketCap": 30000,
  "bucketPerMin": 100,
  "dailyLogin": 10000,
  "xpPer1000": 10,
  "xpFinish": 50,
  "xpRecord": 50,
  "xpFirstDaily": 200,
  "feeExempt": ["hilo", "rally", "mines", "drop"],
  "partyFee": false,
  "partyXp": false,
}
```

- 后台页：`apps/admin` 的「经营参数」。

## 7. 数据迁移（`0026_economy_v2.sql`）

- `users` 加列：`bucket`（NULL = 满）、`bucket_at`、`xp`、`free_plays_used`、`xp_day`。不重建 `ledger`。
- 新表 `plays`、`game_bests`。
- 老玩家经验 = 累计消耗 ÷ 100（各级旧门槛换算后都不低于新门槛），**不降级**。
- 改版前注册的账号每人补 30,000（和新注册 5 万看齐），流水 `bonus` / `register-topup:<userId>`。
- 开局费走钱包的部分记流水 `type = 'spend'`、`item = 'play'`、`ref = playId`；退还记 `adjust` / `refund:<playId>`。桶的部分只记在 `plays` 表。

## 规则来源

用户 2026-12-22：每局 5000、道具价不变；桶上限 3 万、每分钟 +100；注册 5 万、每日登录 1 万；等级按经验值，竞猜下注同样给经验、不设限制；军衔名小兵→皇帝。方案全文：项目文档《SunQQ 经营方式与首页改版方案》。

## 变更记录

- 2026-12-22 初稿。
- 2026-12-22 钱包里的都能送好友，取消"绑定阳光"。
- 2026-12-22 好友对战不收费、不给经验（`party`、`partyFee`、`partyXp`）。
