# 阳光消耗排行榜和名次奖励

> **已停止（2026-12-22 改版）**：首页换成了游戏记录榜（`records.md`）。到 `records.spendStopAt` 时最后结算一次日榜和周榜（周榜只算到停止时间），之后不再发奖；已发的奖励 Key 30 天内照常可领。接口保留。

## 榜单

`GET /v1/leaderboard/spend?period=day|week`：公开接口，不登录也能看。默认 `day`。

- **消耗口径**和 VIP 一样：道具扣费（`spend`）+ 竞猜下注（`bet`）。竞猜赢回的 Sun（`win`）不抵扣消耗（用户 2026-12-19 定）。
- **日榜** = 印度时间每天 00:00 起；**周榜** = 印度时间周一 00:00 起。
- **只排注册账号**；游客、已注销、被禁用（未到期）或拉黑的账号不上榜。
- 不返回 userId，只给昵称、头像、VIP 等级（按累计消耗）、本期消耗和这个名次的奖励。
- 带注册账号的 token 时多返回 `me`：`{ rank, spent }`（没消耗时 `rank` 为 null）；不带或游客 token 时 `me` 为 null。
- 前八名服务端缓存 `LEADERBOARD_CACHE_SEC` 秒（默认 60）；响应 `cache-control: no-store`。

```json
{
  "period": "day",
  "since": 1797186600000,
  "endsAt": 1797273000000,
  "updatedAt": 1797671083725,
  "rewards": [500000, 200000, 100000, 50000, 50000, 50000, 50000, 50000],
  "top": [
    {
      "rank": 1,
      "name": "Arjun_King",
      "avatar": "👑",
      "level": 9,
      "spent": 86500000,
      "reward": 500000,
      "isMe": false
    }
  ],
  "me": { "rank": 9, "spent": 52000 }
}
```

## 奖励（用户 2026-12-19 定）

| 名次 | 周榜       | 日榜      |
| ---- | ---------- | --------- |
| 1    | 3,000,000  | 500,000   |
| 2    | 2,000,000  | 200,000   |
| 3    | 1,000,000  | 100,000   |
| 4–8  | 各 500,000 | 各 50,000 |

- 发放方式：每人一个**兑换 Key**，面额等于奖励。Key 是**专属**的（`keys.owner_user_id`），只有获奖者本人能兑换，别人拿到也是 `KEY_INVALID`；30 天有效；**不享受 VIP 兑换加赠**。
- 结算：cron 每天 UTC 18:35（印度时间 00:05）跑，结算上一期日榜和上一期周榜；读榜接口也会顺手检查一次。每期只结算一次（`leaderboard_settlements` 主键），Key 和发奖记录在同一个事务里写入。
- 额度存在 `settings` 表（`key = 'leaderboard'`），运营后台「排行榜奖励」可以改，下一次结算生效。

## 接口

- `GET /v1/me/rewards`（登录）：我的奖励列表，带 Key 明文（只给本人）和状态 `ready | redeemed | expired`。
- `POST /v1/me/rewards/:id/claim`（登录）：一键领取，等同于用这个 Key 兑换。返回 `{ credited, balance }`。
- `GET /v1/admin/leaderboard/rewards`：发奖记录（Key 只显示末 4 位）、结算记录、当前额度。
- `PUT /v1/admin/leaderboard/rewards`：`{"day":[...],"week":[...]}`，最多 8 个。
- `POST /v1/admin/leaderboard/settle`：手动补结算上一期（已结算的不会重复发）。

## 上线

迁移 `0012_leaderboard_rewards.sql`（只加列和新表）。**先在线上跑迁移，再合并代码。**
