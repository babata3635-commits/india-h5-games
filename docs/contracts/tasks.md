# 任务大厅：每日登录、看视频、邀请好友

- 主写：任务大厅线程（分支 `claude/project-thread-lmd88b`）　依赖：经营核心 v2（`economy-v2.md`，迁移 0026）
- 迁移：`0027_tasks.sql`（表 `task_watches`、`referrals`、`user_marks`）
- 奖励都走 `grantReward()`（`services/sun-api/src/economy.ts`）进钱包，流水 `type = 'bonus'`。

## 规则（默认值，后台「任务大厅」页可改，settings key `tasks`）

| 任务     | 奖励   | 规则                                                                                             |
| -------- | ------ | ------------------------------------------------------------------------------------------------ |
| 每日登录 | 10,000 | 只给注册账号，印度时间 0 点刷新。金额在 `economy.dailyLogin`（后台「经营参数」页）               |
| 看视频   | 20,000 | 播放满 30 秒才能领，每天最多 5 次，默认只给注册账号（`videoGuests`）。没有启用的视频时任务不显示 |
| 邀请好友 | 50,000 | 被邀请人注册并玩满 3 局后，邀请人来领；每天最多领 5 个，多的留到第二天                           |
| 注册     | 50,000 | 只在游客的任务大厅里提示，奖励本身是 `bonus.register`（注册时自动发）                            |

防刷：

- 邀请：被邀请人必须是 72 小时内的新账号（`inviteMaxAgeHours`），一个账号只能绑一次邀请人；领取时比对双方最近 30 天用过的 IP 和设备，重合就作废（`referrals.status = 'rejected'`）。IPv6 只比前 64 位。IP、设备只存 HMAC。
- 看视频：服务端记开始时间，没满秒数领不了；同一时间只有一次观看有效（开新的会顶掉没领的）；流水 ref `task-video:<用户>:<日>:<第几次>`，并发重复领只成一次。

## 接口（都要登录 token）

### `GET /v1/tasks?dev=<设备摘要>`

`dev` 可省，是大厅算的设备摘要（SHA-256，不是游客设备 ID 原文），只用来做邀请的同设备比对。

```jsonc
{
  "registered": true,
  "claimable": 2, // 现在能领/能做的任务数，首页入口红点用
  "daily": { "amount": 10000, "enabled": true, "claimable": true, "nextAt": 1798050600000 },
  "video": {
    "enabled": true,
    "reward": 20000,
    "perDay": 5,
    "done": 1,
    "minSec": 30,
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

### `POST /v1/tasks/video/start`　`{ "videoId"? }`

不传 `videoId` 时放这个人看过次数最少的。返回 `{ watchId, video: { id, url, poster, title, link }, minSec, claimAt, reward, done, perDay }`。当天看满返回 429 `DAILY_LIMIT`；游客（默认）返回 403。

### `POST /v1/tasks/video/claim`　`{ "watchId" }`

`{ granted: true, amount, balance, done, perDay }` 或 `{ granted: false, reason: "too_soon" | "limit" | "already" | "expired" | "busy", waitMs? }`。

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

## 以后

- 谷歌激励广告（H5 Games Ads / AdMob，第 7 批）审核通过后，作为另一种视频来源加进「看视频」。
