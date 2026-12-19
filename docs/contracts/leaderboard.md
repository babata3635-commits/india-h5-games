# 阳光消耗排行榜

`GET /v1/leaderboard/spend?period=week|all`：公开接口，不登录也能看。默认 `week`。

- **消耗口径**和 VIP 一样：道具扣费（`spend`）+ 竞猜净输（`bet + win` 为负的部分；净赢不抵消道具消耗）。
- **本周** = 印度时间周一 00:00 起；**all** = 累计。
- **只排注册账号**；游客、已注销、被禁用（未到期）或拉黑的账号不上榜。
- 不返回 userId，只给昵称、头像、VIP 等级（按累计消耗）和本周期消耗。
- 带注册账号的 token 时多返回 `me`：`{ rank, spent }`（没消耗时 `rank` 为 null）；不带或游客 token 时 `me` 为 null。
- 前八名服务端缓存 `LEADERBOARD_CACHE_SEC` 秒（默认 60）；响应 `cache-control: no-store`。
- 不需要新迁移（只读 ledger / profiles / users）。

```json
{
  "period": "week",
  "since": 1797186600000,
  "updatedAt": 1797671083725,
  "top": [
    {
      "rank": 1,
      "name": "Arjun_King",
      "avatar": "👑",
      "level": 9,
      "spent": 86500000,
      "isMe": false
    }
  ],
  "me": { "rank": 9, "spent": 52000 }
}
```

大厅：`apps/lobby/components/SpendLeaderboard.tsx`，电脑端在首页横幅右侧，手机端在横幅下面。
