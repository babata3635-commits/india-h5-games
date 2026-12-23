# 任务大厅：每日登录、看视频、邀请好友

- 主写：任务大厅线程（分支 `claude/project-thread-lmd88b`）　依赖：经营核心 v2（`economy-v2.md`，迁移 0026）
- 迁移：`0027_tasks.sql`（表 `task_watches`、`referrals`、`user_marks`）
- 奖励都走 `grantReward()`（`services/sun-api/src/economy.ts`）进钱包，流水 `type = 'bonus'`。

## 规则（默认值，后台「任务大厅」页可改，settings key `tasks`）

| 任务       | 奖励             | 规则                                                                                                                                                                                      |
| ---------- | ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 每日登录   | 10,000           | 只给注册账号，印度时间 0 点刷新。金额在 `economy.dailyLogin`（后台「经营参数」页）                                                                                                        |
| 看视频     | 20,000 / 10,000  | 时长 ≥ 30 秒的视频看满 30 秒得 20,000；更短的（10、15 秒）看完整条得 10,000。每天最多 30 次（长短合计），印度时间 0 点重置，默认只给注册账号（`videoGuests`）。没有启用的视频时任务不显示 |
| 看视频达标 | 50,000 / 100,000 | 当天累计看满 5 次、10 次各领一次（`videoGoals`），达标后任务大厅出现领取按钮，计入入口的可领数                                                                                            |
| 邀请好友   | 50,000           | 被邀请人注册并玩满 3 局后，邀请人来领；每天最多领 5 个，多的留到第二天                                                                                                                    |
| 注册       | 50,000           | 只在游客的任务大厅里提示，奖励本身是 `bonus.register`（注册时自动发）                                                                                                                     |

防刷：

- 邀请：被邀请人必须是 72 小时内的新账号（`inviteMaxAgeHours`），一个账号只能绑一次邀请人；领取时比对双方最近 30 天用过的设备，重合就作废；同 IP 检查默认关（`inviteBlockSameIp`，用户 2026-12-22 定），后台可打开（`referrals.status = 'rejected'`）。IPv6 只比前 64 位。IP、设备只存 HMAC。
- 看视频：服务端记开始时间，没满秒数领不了；同一时间只有一次观看有效（开新的会顶掉没领的）；流水 ref `task-video:<用户>:<日>:<第几次>`，并发重复领只成一次。

## 接口（都要登录 token）

### `GET /v1/tasks?dev=<设备摘要>`

`dev` 可省，是大厅算的设备摘要（SHA-256，不是游客设备 ID 原文），只用来做邀请的同设备比对。

```jsonc
{
  "registered": true,
  "claimable": 2, // 现在能直接领的奖励数（每日登录、达标奖、邀请），首页入口红点用
  "daily": { "amount": 10000, "enabled": true, "claimable": true, "nextAt": 1798050600000 },
  "video": {
    "enabled": true,
    "longReward": 20000,
    "shortReward": 10000, // 没有这类视频时为 null
    "minSec": 30,
    "perDay": 30,
    "done": 6,
    "goals": [
      { "count": 5, "reward": 50000, "claimed": false, "ready": true },
      { "count": 10, "reward": 100000, "claimed": false, "ready": false },
    ],
    "allowed": true,
    "nextAt": 1798050600000,
  },
  "invite": {
    "enabled": true,
    "reward": 50000,
    "perDay": 5,
    "minPlays": 3,
    "code": "12345678", // 自己的玩家 ID；游客为 null
    "ready": 1,
    "todayLeft": 5,
    "pending": 2,
    "paid": 3,
    "friends": [
      { "name": "Asha", "status": "pending", "registered": true, "plays": 2, "at": 1798000000000 },
    ],
  },
  "register": { "amount": 50000, "done": true },
}
```

### `POST /v1/tasks/daily/claim`

同 `/v1/daily/claim`。

### `POST /v1/tasks/video/start`　`{ "videoId"?, "skip"? }`

不传 `videoId` 时按列表顺序轮着放：从这个人上次打开的那条往后排，没看完就关掉的也算放过；后台给某条设了每人每天上限（`videos[].perUser`，0 = 不限）时，到了就跳过，每条都设了且都到了就算当天看满，`perDay` 也按各条上限之和算。`skip` 是放不出来的视频 id 列表（大厅播放失败时自动换下一条用），全被跳过时返回 404 `NOT_FOUND`。返回 `{ watchId, video: { id, url, poster, title, link }, minSec, claimAt, reward, done, perDay }`。当天看满返回 429 `DAILY_LIMIT`；游客（默认）返回 403。

### `POST /v1/tasks/video/claim`　`{ "watchId" }`

`{ granted: true, amount, balance, done, perDay }` 或 `{ granted: false, reason: "too_soon" | "limit" | "already" | "expired" | "busy", waitMs? }`。

### `POST /v1/tasks/video/goal`　`{ "count": 5 }`

领当天累计达标奖。`{ granted: true, amount, balance, nextAt }` 或 `{ granted: false, reason: "not_yet" | "already" }`。

### `POST /v1/tasks/invite/bind`　`{ "code": "<玩家ID>", "dev"? }`

被邀请的新账号调（大厅在网址带 `?inv=<玩家ID>` 时自动调）。游客也能先绑，注册后才算数。返回 `{ bound: true }` 或 `{ bound: false, reason: "unknown" | "self" | "too_old" | "already" | "disabled" }`。

### `POST /v1/tasks/invite/claim`

一次领完已达标的（受每日个数限制）。返回 `{ granted, amount, rejected, waiting, balance? }`。

## 大厅

- `lib/tasks.ts`：`useTasks()`、`refreshTasks()`、`captureInvite()`（Providers 里打开页面时跑）。
- `components/TaskHall.tsx`：首页入口条 `TaskHallEntry`、弹窗、看视频窗口（视频按原比例完整显示，竖版、横版、方形都不裁切）。
- 打开弹窗：`useUI().openTasks()`。「阳光不够」面板里也有入口。
- 邀请链接：`https://sunqq.app/?inv=<玩家ID>&utm_source=invite&utm_medium=friend`。

## 后台

- `PUT /v1/admin/settings/tasks`，字段见 `TaskSettings`（`services/sun-api/src/settings.ts`）。视频地址必须是 https。
- 视频用短剧站已有的视频地址，只引用，不改动短剧站资源（用户 2026-12-22）。

每个视频带时长 `sec`（后台填地址时自动识别），决定按长视频还是短视频算。

## 以后

- 谷歌激励广告（H5 Games Ads / AdMob，第 7 批）审核通过后，作为另一种视频来源加进「看视频」。
