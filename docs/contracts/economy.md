# 经济数值约定 v1

- 主写：玩法组　审核：架构组
- 状态：草案 v1
- 数据：`content/economy/prices.json`　说明：`content/economy/economy.md`

## 1. 原则

- 游戏**只上报** `item / level / clientOrderId`（由 SDK 生成），从不上报价格；扣多少由 sun-api 按当时的价格表决定。
- 游戏按钮上显示的价格来自 `SunSDK.init()` 返回的 `prices`（即 `GET /v1/prices?gameId=`），只是参考；确认弹窗由大厅显示真实价格。
- 查价顺序和 SDK 的 `findPrice` 一致：先找 `item + level`，没有再用该 `item` 的默认价。

## 2. `prices.json` 格式

```jsonc
{
  "version": 1,
  "global": { "items": [{ "item": "revive", "price": 5000 }] }, // 全局默认，gameId = "*"
  "games": {
    "runner": {
      "gameId": "runner",
      "items": [
        { "item": "revive", "price": 12000 }, // 默认价（必须有）
        { "item": "revive", "level": 1, "price": 3000 }, // 指定 level 的价格
      ],
    },
  },
  "limits": {
    "perRun": { "runner.revive": 3 }, // 每局上限，由游戏执行
    "dailySpendCapSun": 60000, // 建议的每日上限（服务端尚未实现）
    "gameLimits": [
      { "gameId": "runner", "maxScorePerSec": 90, "maxScoreBase": 2000, "maxLevel": 4 },
    ],
  },
}
```

`games.<id>` 整块可以直接作为 `PUT /v1/admin/prices` 的请求体；`limits.gameLimits` 的每一项可以直接作为 `PUT /v1/admin/game-limits` 的请求体。

## 3. 每款游戏里 `level` 的含义

| gameId    | `level` 的含义                                                                                                         | 用到的 item                                                                                                                             |
| --------- | ---------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `runner`  | 无尽模式没有关卡：`revive` 的 level = 本局第几次复活（1–3）；`shield` 不带 level                                       | `revive`、`shield`                                                                                                                      |
| `match3`  | 关卡号 1–30                                                                                                            | `extra_moves`、`hint`、`skip_level`                                                                                                     |
| `cricket` | 关卡号 1–20                                                                                                            | `reroll`（重打本球）、`revive`、`skip_level`                                                                                            |
| `diya`    | 关卡号 1–30                                                                                                            | `hint`（摆对并锁住一块）、`extra_moves`（+5 步）、`skip_level`                                                                          |
| `blocks`  | 无尽模式：`revive` 的 level = 本局第几次复活（1–2，服务端按次数数）；`reroll` 不带 level                               | `reroll`（换一批块）、`revive`（清空中间 4×4）                                                                                          |
| `rang`    | 关卡号 1–30                                                                                                            | `hint`（下一步）、`extra_moves`（+1 空瓶）、`skip_level`                                                                                |
| `chakka`  | 生涯关卡号 1–60（`skip_level`）；`revive` 的 level = 本局第几次复活（1–2，服务端按次数数）；`hint`/`reroll` 不带 level | `hint`（读球：接下来 6 球显示真实球型和落点）、`reroll`（重投上一球）、`revive`（多 1 个门）、`skip_level`                              |
| `qila`    | 关卡号 1–999（`revive` 由服务端按本局次数数）                                                                          | `revive`、`extra_moves`（补给箱 +160 金币）、`skip_level`                                                                               |
| `bagh`    | 关卡号 1–999（`revive` 由服务端按本局次数数）                                                                          | `revive`、`extra_moves`（水桶 +250 水）、`skip_level`                                                                                   |
| `jod`     | 关卡号 1–999（`revive` 由服务端按本局次数数）                                                                          | `revive`、`extra_moves`（+5 步）、`skip_level`                                                                                          |
| `kancha`  | 关卡号 1–999（`revive` 由服务端按本局次数数）                                                                          | `revive`、`extra_moves`（+5 颗弹珠）、`skip_level`                                                                                      |
| `bazaar`  | 关卡号 1–999（`revive` 由服务端按本局次数数）                                                                          | `hint`（吸铁石）、`reroll`（洗牌）、`extra_moves`（移到推车）、`revive`、`skip_level`                                                   |
| `bhoot`   | 关卡号 1–30（`revive`、`reroll` 由服务端按本局次数数）                                                                 | `extra_moves`（补给箱：鞭炮串 ×2、冰冻 ×1、双倍火力 ×1）、`shield`（护墙 ×2）、`reroll`（换一批技能卡，递增价）、`revive`、`skip_level` |
| `jet`     | 关卡号 1–999（`revive` 由服务端按本局次数数）                                                                          | `revive`、`extra_moves`（+2 个烟花筒炸弹）、`skip_level`                                                                                |
| `shaadi`  | 无关卡，道具都不带 level；上报的 level = 当前章节号（第二季起接着编）                                                  | `extra_moves`（+100 体力）、`hint`（魔法棒 +1）、`reroll`（换一张订单）、`skip_level`（直接完成当前装修）                               |
| `sadak`   | 关卡号 1–999（`revive` 由服务端按本局次数数）                                                                          | `shield`（防撞一次）、`extra_moves`（氮气加满）、`revive`（无尽模式时间用完加 20 秒）、`skip_level`                                     |
| `gaon`    | 关卡号 1–999（`revive` 由服务端按本局次数数）                                                                          | `extra_moves`（+25 路砖）、`shield`（下一次季风不淹路）、`revive`（需求减半、倒计时清零）、`skip_level`                                 |
| `carrom`  | 段位 1–12（`revive` 由服务端按本局次数数）                                                                             | `hint`（高手瞄准线，每局 5 次）、`reroll`（重打上一杆，每局 3 次）、`revive`（输了把对方最后一子摆回，每局 2 次）                       |
| `goti`    | 段位 1–12（结算后的段位；`revive` 由服务端按本局次数数）                                                               | `reroll`（重掷骰子）、`shield`（护盾 3 回合）、`revive`（被吃的棋子放回原位）                                                           |

`reportProgress / gameOver` 里的 `level`：match3 和 cricket 是关卡号；runner 是“本局已复活次数 + 1”（1–4）。`score`：runner 是总分，match3 是关卡分数，cricket 是本局得分（runs），diya 是星数 × 1000 + 剩余步数 × 100（跳关报 0），blocks 是总分（level = 已复活次数 + 1），rang 是星数 × 1000 + 少用的步数 × 20，qila/bagh 闯关是星数 × 1000 + 剩余生命 × 100（level = 关卡号），无尽模式是撑过的波数 × 100（level = 已通过的最高关）；jod 是合成得分（合成出 n 级加 2^n × 5）+ 过关时每剩一步 20 分，kancha 是每碎一块砖 10 分 + 过关时按少用的回合数加分（两款 level 都是关卡号，无尽模式报已通过的最高关）；jet 是击落分 + 宝石 25 分 + 过关奖励（每剩 1 颗心 100、无伤 300），level 同 kancha；chakka 是本局得分（runs），level：生涯是关卡号，Super Over 是已复活次数 + 1；goti 是单局得分（到家每子 100 + 吃子每次 40 + 获胜 500，乘段位加成，封顶 3000），level 是结算后的段位 1–12；sadak 是骑行距离分 + 擦身而过 / 超车加分 + 完赛名次奖励，level 同 kancha（无尽模式报已通过的最高关）；gaon 是满足的需求数（节庆期间每个 2 分），level 同 kancha；carrom 是单局得分（自己进洞每子 100 + 盖皇后 300 + 获胜 500 + 每个台面分 40，乘段位加成，封顶 3000），level 是结算后的段位 1–12；bazaar 是每消一组 30 分 × 连击倍率（1 + 0.1 × 连击，最多 ×2）+ 每张金牌 50 分，Mela Rush（无尽）每清空一波再加 100 × 波数，level 同 kancha（无尽模式报已通过的最高关）；bhoot 是赶走小鬼的分（8–60，精英 +100，Boss 800/2000）+ 过关奖励（最多 600），level 是关卡号 1–30（无尽报已通过的最高关）。每局上限：`hint` 5 次、`reroll` 3 次、`extra_moves` 3 次、`revive` 2 次（见 `limits.perRun`）。

## 4. 对接口约定的改动（需要架构组、引擎组确认）

- **新增 item `shield`**（跑酷开局护盾）。本 PR 已经在 `packages/sun-sdk` 的 `SunItem`、默认价格和 `sdk-protocol.md` 里加上；sun-api 的 item 白名单和种子价格需要架构组同步加，否则 `shield` 扣费会被拒绝（游戏侧只是买不了护盾，不影响其他功能）。
- 跑酷用 `level` 表示“第几次复活”来实现递增价。服务端如果想防止客户端一直报 `level: 1`，可以按 `sessionId` 数本局已成功的 `revive` 次数来校验或直接定价。

## 5. 游戏侧的判定规则（影响难度和道具价值）

- 板球：完美击球不会出局；“good”里点早了会打高球（可能 4 分，也可能被接杀，守场员越多越危险），点晚了是贴地球（安全，1–2 分）。第 8 关起只有 2 个门。调参脚本 `content/art/pipeline/cricket.py` 已按这套规则重跑，关卡目标分随之更新。
- 三消：过关后剩余步数会变成直线块引爆（每步另加 80 分），所以星级比内容组机器人估的容易一点。
