# 阳光 SDK 协议 v1

- 主写：引擎组　审核：架构组、玩法组
- 状态：草案 v1
- 实现：`packages/sun-sdk`（游戏端 `SunSDK`，大厅端 `SunHost`）

游戏运行在大厅页面的 `<iframe>` 里，二者用 `window.postMessage` 通信。游戏**永远不直接调用钱包 API**，所有扣费都由大厅发起，确认弹窗也由大厅显示。

## 1. 游戏端 API

```ts
import { SunSDK } from '@khelo/sun-sdk';

const { userId, balance, prices } = await SunSDK.init({ gameId: 'sun-runner' });

const r = await SunSDK.requestSpend('revive', { level: 3 });
if (r.ok) {
  // r.ticket：服务端一次性凭证，gameOver/sessions/end 时带回
  // r.balance：扣费后的余额
} else {
  // r.reason: 'cancelled' | 'insufficient' | 'error'
}

SunSDK.reportProgress({ level: 3, score: 1200 });
SunSDK.gameOver({ level: 3, score: 1500 });
SunSDK.onPause(() => scene.pause());
SunSDK.onResume(() => scene.resume());
SunSDK.onBalance((balance) => updateHud(balance)); // 余额变化（例如玩家在大厅兑换了 Key）
SunSDK.onLang((lang) => setLang(lang)); // 玩家在大厅切换语言
```

`item` 取值与钱包 API 一致：`revive | skip_level | extra_moves | hint | reroll | shield`（`shield` 是玩法组新增的跑酷开局护盾，见 `economy.md` 第 4 节）。

`prices` 结构：`Array<{ item, level?, price }>`，与 `GET /v1/prices` 一致。没有 `level` 的条目是该道具的默认价格。

## 2. 消息格式

所有消息都是普通 JSON 对象：

```ts
interface Envelope {
  type: string; // 'khelo24:<名字>'，例如 'khelo24:spend'
  v: 1; // 协议主版本号
  id?: string; // 请求 id（请求/响应配对用；事件没有 id）
  payload?: unknown;
}
```

消息沿用 khelo24 现有桥接（`public/games/khelo-bridge.js`）的 `khelo24:` 前缀。下面表格里的 type 都省略了前缀。

**和旧桥接的区别**：旧的 `khelo24:spend` 由游戏自己报 `sun` 数额；v1 改为游戏只报 `item / level / clientOrderId`，**价格由服务端决定**。v1 消息一定带 `v` 字段，没有 `v` 的旧消息会被 SDK 忽略；大厅迁入后如需过渡期兼容旧游戏，由大厅侧单独处理，且价格仍以服务端为准。

### 游戏 → 大厅

| type       | payload                                                      | 需要响应 | 超时                                 |
| ---------- | ------------------------------------------------------------ | -------- | ------------------------------------ |
| `init`     | `{ gameId, sdkVersion }`                                     | 是       | 5 秒                                 |
| `spend`    | `{ item, level?, clientOrderId, sunUsed?, adUsed?, gives? }` | 是       | 300 秒（含玩家看弹窗、看视频的时间） |
| `progress` | `{ level, score, cleared? }`                                 | 否       | —                                    |
| `gameOver` | `{ level, score }`                                           | 否       | —                                    |
| `step`     | `{ step }`                                                   | 否       | —                                    |

### 大厅 → 游戏

| type       | payload                                                              | 说明                                  |
| ---------- | -------------------------------------------------------------------- | ------------------------------------- |
| `response` | `{ ok: true, result }` 或 `{ ok: false, error: { code, message? } }` | 对带 `id` 请求的响应，`id` 与请求相同 |
| `pause`    | —                                                                    | 大厅弹窗、切后台、打开兑换窗口时发送  |
| `resume`   | —                                                                    | 恢复游戏                              |
| `balance`  | `{ balance }`                                                        | 余额变化推送                          |
| `lang`     | `{ lang }`                                                           | 玩家在大厅切换了语言（`en` / `hi` …） |

### 结果

- `init` 成功：`result = { userId, balance, prices, sessionId }`
- `spend` 成功：`result = { ticket, orderId, balance }`
- `spend` 失败：`error.code` 为 `cancelled`（玩家取消）、`insufficient`（余额不足，大厅已引导去兑换 Key 且玩家没有完成兑换）、`error`（其他错误）

SDK 把 `spend` 的结果转换成 `{ ok:true, ticket, balance }` / `{ ok:false, reason }` 返回给游戏，**SDK 不会抛异常**（超时也返回 `reason:'error'`）。

### 竞猜对局（`round`、`reveal`、`openRedeem`）

- 游戏 → 大厅 `round`（带 `id`，有响应）：payload 是钱包的 `RoundRequest` 去掉 `gameId`（大厅按注册表填，游戏不能冒充别的游戏）：`{op:"config"}`、`{op:"current"}`、`{op:"start", clientRoundId, params, defer?}`、`{op:"act", roundId, actionId, seq, action, defer?}`。每条都可以带 `variant: "max"`，表示 Max 版：大厅把 gameId 换成 `<gameId>-max`（押注翻倍）；其他 variant 值被拒绝。响应 `result` 是 `RoundResponse`。失败时 `error.code` 为 `insufficient` 或 `error`，`error.message` 是服务端错误码（`DAILY_LIMIT`、`ROUND_CONFLICT`、`WAGER_DISABLED`、`WAGER_FUNDS`、`WAGER_REGION`、`unsupported`…）。
- `defer: true`：结算后大厅先不更新页头余额（防止开奖动画还没播完就剧透），游戏播完后发 `reveal`（无 payload），大厅再刷新余额。
- `openRedeem`（无 payload）：请大厅打开 Key 兑换窗口。
- `openGames`（无 payload）：玩家点了游戏主页左上角的「更多游戏」，大厅盖一层游戏列表（所有自研游戏都可用，不限竞猜）。游戏端：`SunSDK.openGames()`。
- 游戏端用 `SunSDK.requestRound(...)`、`SunSDK.reveal()`、`SunSDK.openRedeem()`；`games/_kit/src/wager.ts` 有更方便的封装。

## 3. 扣费流程

```
游戏                      大厅 (SunHost)                     sun-api
 |-- spend(revive,L3) -->|
 |<------ pause ---------|  显示确认弹窗「复活 ☀5,000？」
 |                       |  玩家确认
 |                       |-- POST /v1/spend {gameId,item,level,clientOrderId} -->|
 |                       |<---------- {orderId, ticket, balance} ----------------|
 |<-- response(ok) ------|
 |<------ resume --------|
```

- 余额不足（预检或接口返回 `INSUFFICIENT`）：大厅打开 Key 兑换窗口；兑换成功后回到确认弹窗，玩家关掉则返回 `insufficient`。
- `clientOrderId` 由 SDK 生成（`<gameId>-<时间戳>-<随机>`），网络重试时保持不变，服务端按它幂等。
- 大厅在游戏开局（`init`）时调用 `POST /v1/sessions/start`，在 `gameOver` 时调用 `POST /v1/sessions/end`，并带上本局所有 `ticket`。

## 4. 安全

- 大厅只处理 `event.source === iframe.contentWindow` 且 `event.origin` 等于游戏地址 origin 的消息。
- 游戏端只处理 `event.source === window.parent` 的消息。
- 价格以大厅/服务端为准，游戏传来的价格一律不信任（协议里游戏也不传价格）。
- `ticket` 只在服务端校验，前端不解析。

## 5. 模拟模式（mock）

模拟模式用本地假钱包，**只用于开发**。必须显式打开：`SunSDK.init({ gameId, allowMock: true })`。游戏模板传的是 `import.meta.env.DEV`（或构建时设 `VITE_SUN_MOCK=1`），所以正式包里永远是关的。

打开后，满足以下任一条件就进入模拟模式：

- URL 带 `?sdk=mock`
- 游戏不在 iframe 中（`window.parent === window`）

没打开时：在 iframe 里走大厅；不在 iframe 里则 `init` 失败（`no_host`），游戏应当照常可玩，只是不提供花 Sun 的入口。

假钱包：初始 100,000 Sun，余额存 `localStorage`（键 `sun-sdk:mock-wallet`），价格用 SDK 内置默认价，确认弹窗由 SDK 自己画在页面上。URL 带 `?sdk=mock&balance=0` 可模拟余额不足。

## 5.1 字段格式（大厅和服务端都会校验）

- `gameId`：`[a-z0-9][a-z0-9-]{0,39}`
- `clientOrderId`：`[A-Za-z0-9_.:-]{8,100}`（SDK 自动生成）
- `level`：正整数，可省略
- 设备 id、登录 token 只存在大厅，不会出现在游戏的 URL 或任何发给 iframe 的消息里。

## 6. 版本

- `v` 是协议主版本号。不兼容改动才升级，并在本文件写迁移说明。
- 兼容改动（新增可选字段、新增消息类型）不升级 `v`；收到不认识的 `type` 一律忽略。
- 大厅收到 `v` 不等于自己支持的版本时，对请求返回 `error.code = 'error'`、`message = 'unsupported_version'`。

`step`（可选，只做统计）：`ready` 加载完、菜单出来了（共用底层自动报，大厅统计打开速度）；其余是新玩家走到了哪一步，`play` 开始第一局、`move1` / `move5` 自己走完第 1 / 5 步，用 `SunSDK.reportStep()` 报。可以重复报，大厅每台设备只记第一款游戏、每步一次。`play` / `move1` / `move5` 目前只有 carrom 报。`real` 是玩家真的在操作了（jet：这次打开累计操控满 3 秒；kancha：发射满 2 回合。只报一次），大厅发像素事件 PlayedGame；自动开局、误点不能报。

`progress` / `gameOver` 的 `cleared`（可选）：玩家累计已通过的关卡数。有关卡的游戏应该报，大厅的游客试玩限制（apps/lobby/lib/guest-gate.ts）据此在通关第 2 关后提示注册（可以继续以游客身份玩）；不报时按 `level > 2` 判断。

## 7. 看广告换道具（可选，约定见 `item-ads.md`）

- `init` 的结果可能带 `ads: { items, perRun, adOnly?, sunPerRun? }`：这些道具可以看视频拿。游戏照旧发 `spend`（带上这一局阳光次数、视频次数是不是用完了），大厅弹窗让玩家选阳光或视频，`adOnly` 的直接放视频；看完返回成功（`result.ad = true`，`ticket`、`orderId` 为空，余额不变）；失败时 `error.message` 为 `ad_limit`（次数用完）或 `ad_error`。
- `spend` 可带 `gives: { sun, ad }`（都是 1–99 的整数）：花 Sun 和看视频各给几个，弹窗在两个按钮上标「+1」「+2」。只用来显示，发多少由游戏按 `result.ad` 自己算；不带就不标。
- 大厅进游戏时没查到这个设置（断网、服务器出错）时，`init` 照常返回、不带 `ads`，大厅在后台补查，查到后发一条 `itemAds`（payload 同 `ads`）；游戏里 `SunSDK.onItemAds(cb)` 会回调。
- 放视频时的 `pause` 带 payload `{ quiet: true }`：游戏除了暂停还要静音，`resume` 时恢复。其他情况的 `pause` 没有 payload。
- `gameOver` 可以多带 `won`（布尔）：这一局过没过关。大厅用它记通过率。
