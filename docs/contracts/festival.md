# 节日活动·砸金蛋

- 主写：节日活动线程（分支 `claude/project-thread-n989hd`）　依赖：经营核心 v2（`plays` 表、`grantReward` 的流水写法）、任务大厅（`user_marks`）
- 迁移：`0030_festival.sql`（只新增表 `festival_draws`）
- 默认关。关着时 `/v1/promo` 里 `festival.active = false`，大厅不渲染入口，其他页面和接口不受影响。
- 第一期只有阳光奖。头像框、实物奖以后加（`kind` 字段已留）。

## 规则（settings key `festival`，后台「节日活动」页）

| 参数              | 默认       | 说明                                                                       |
| ----------------- | ---------- | -------------------------------------------------------------------------- |
| `enabled`         | false      | 总开关                                                                     |
| `eventId`         | `egg-1`    | 这一期的编号。换编号后次数、库存、记录都从头算                             |
| `startAt/endAt`   | 0          | 起止时间（毫秒，**服务器时间**；后台按印度时间填）。0 = 不限               |
| `playsPerHammer`  | 3          | 每玩完几局得一把锤子                                                       |
| `videosPerHammer` | 5          | 每看完几条任务大厅的视频得一把锤子。0 = 看视频不给                         |
| `freeHammers`     | 0          | 每天白送几把                                                               |
| `hammersPerDay`   | 3          | 每人每天最多砸几次（印度时间 0 点重置）                                    |
| `registeredOnly`  | true       | 只有注册账号能砸                                                           |
| `oneDevice`       | true       | 同一台设备每天只有一个账号能砸（比对 `user_marks` 的设备摘要，最近 30 天） |
| `dailyBudget`     | 20,000,000 | 全站每天最多发多少阳光。超了以后只出保底奖。0 = 不限                       |
| `testIds`         | []         | 测试账号（玩家 ID）。活动关着、没到时间也能看到入口并真的砸                |
| `prizes`          | 5 档       | `{ id, nameEn, nameHi, kind: "sun", amount, pct, stock, big }`，1–12 个    |

保存时服务端校验，不通过整份不保存：概率 `pct`（最多两位小数）加起来必须正好 100；奖品编号不重复；至少一个奖 `stock = 0`（不限量）。

锤子不单独存：`今天的锤子 = min(hammersPerDay, freeHammers + 今天玩完的局数 ÷ playsPerHammer + 今天看完的视频数 ÷ videosPerHammer) − 今天已砸次数`。
"看完的视频数"= 今天任务大厅发出的看视频奖励笔数（`ledger.note = 'task-video'`）。只读不写，看视频自己的奖励和每日次数不受影响。
"玩完的局"= `plays` 里今天结束、玩满 `economy.minPlaySec` 秒、没退还、不是好友对战的局（不看分数，分数是前端报的）。

保底奖 = 不限量的奖里金额最小的那个。抽到的奖库存出完、或加上它会超过当天预算时，换成保底奖，`festival_draws.rolled` 记原来抽到的编号。保底奖不受预算限制。

流水：`ledger.type = 'bonus'`，`note = 'festival'`，`ref = festival:<eventId>:<userId>:<day>:<seq>`。

## 接口

### `GET /v1/promo`（多一段，不用登录）

`"festival": { "active": true, "testers": false, "eventId", "titleEn", "titleHi", "endAt" }`；没开时 `{ "active": false, "testers": <有没有测试账号> }`。

### `GET /v1/festival?dev=<设备摘要>`（要登录 token）

```jsonc
{
  "active": true,
  "test": false, // 靠测试账号进来的
  "eventId": "egg-1",
  "titleEn": "Golden Egg",
  "titleHi": "सुनहरा अंडा",
  "endAt": 1799000000000, // 没设为 null
  "serverNow": 1798000000000,
  "registered": true,
  "allowed": true, // 能不能砸（registeredOnly 时游客为 false）
  "hammers": 1, // 现在手里几把
  "drawn": 2, // 今天砸了几次
  "perDay": 3,
  "playsPerHammer": 3,
  "playsToNext": 2, // 再玩几局得下一把；今天已拿满为 0
  "videosPerHammer": 5, // 0 = 看视频不给
  "videosToNext": 3, // 再看几条得下一把；不给或已拿满为 0
  "nextAt": 1798050600000,
  "prizes": [
    {
      "id": "p1",
      "nameEn": "5,000 Sun",
      "nameHi": "…",
      "kind": "sun",
      "amount": 5000,
      "pct": 50,
      "big": false,
    },
  ],
}
```

没开：`{ "active": false, "phase": "off" | "soon" | "ended", "startAt": null }`。

### `POST /v1/festival/draw`（要登录 token）

成功：`{ "ok": true, "prize": { id, nameEn, nameHi, kind, amount, big }, "balance", "hammers", "drawn", "perDay" }`。

没成：`{ "ok": false, "reason": "sign_up" | "no_hammer" | "limit" | "device" | "busy" }`。活动没开返回 403。每个账号每分钟最多 30 次请求。

### 后台

- `PUT /v1/admin/settings/festival`：改参数。
- `GET /v1/admin/festival/stats`：`{ eventId, phase, dailyBudget, today: { draws, players, sun }, total: {…}, byPrize: { <prizeId>: n } }`。
- `GET /v1/admin/festival/draws?limit=100&big=1`：本期最近的中奖记录 `{ items: [{ id, userId, playerId, nickname, prizeId, amount, rolled, at }] }`。
