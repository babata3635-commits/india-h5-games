# 游戏记录榜（改版第 5 批，取代阳光消耗榜）

- 主写：记录榜线程（分支 `claude/project-thread-4c5zeb`）　依赖：经营核心 v2（`economy-v2.md`，`game_bests` 表和 `/v1/play/end`）
- 迁移：`0028_records.sql`（必须在 `0026_economy_v2.sql` 之后跑）
- 用户 2026-12-22 定：消耗榜取消，改成游戏记录榜，先放 12 款，以后按热门调整；手机版可以折叠。方案建议"先只做荣誉不发奖"（分数是前端报的，有作弊风险），用户已确认方案。

## 口径

- 数据来自 `game_bests`：每局 `POST /v1/play/end` 时写入，分数和关卡已按 `game_limits` 核对（超出的局 `ok: false`，不记）。**好友对战不记成绩。**
- 每款游戏一个榜，按后台配置的 `by` 排：
  - `time` = 最快用时（毫秒，越小越好；用户 2026-12-23 定）。只有会上报用时的游戏能选（`settings.ts` 的 `TIME_GAMES`，现在是 `carrom`、`sadak`）。克朗棋只算**困难档、经典局（9 颗子）、赢了**的单机局，暂停和切后台不计时，读档续玩和好友对战不算。赛车只算**第 1 关赛道过关**的用时（每关赛道不一样长，只有同一条能比）。服务端核对：不短于 45 秒、不长于这一局的实际时长，不合理就不记用时。迁移 `0029_record_time.sql` 之前的对局没有用时，补不出来
  - `level` = 最高关（闯关类）。**关卡封顶**：闯关游戏从 999 关改成 100 关后，在 `services/sun-api/src/settings.ts` 的 `LEVEL_CAPS` 加一行（如 `qila: 100`），榜上的成绩（真实玩家、自己的 `me`、虚拟玩家）按 `MIN(最高关, 封顶值)` 显示和排序，全通关的按先达到的排；`game_bests` 里的数据不动，删掉这一行就恢复。每款等自己的 100 关上线时在同一个 PR 里加，不用迁移
  - `score` = 最高分（单局分数能比的：Chakka Champs 的得分、Rangoli Blocks 和 Jugaad Jet 的分数）
- 同分时**先达到的排前面**（`score_at` / `level_at`，迁移 0028 加的列；老数据用最后一次玩的时间）。
- 只排注册账号；游客、已注销、被禁用/拉黑（未到期）的不上榜。游客也有成绩，注册后直接上榜。
- 不返回 userId；只给 8 位玩家 ID（点开资料卡）、昵称、头像、军衔等级。
- 只做荣誉，**不发奖**。后台「人气展示 → 记录榜人气」打开时混入虚拟玩家（用户 2026-12-23 定，`src/hype.ts`）：只影响显示，成绩只涨不跌，同成绩时真实玩家在前，`players` 和 `me.rank` 会算上他们。资料卡能打开，但不收好友申请。

每款按游戏本身的比法排（用户 2026-12-23 定）。默认 12 款（后台「记录榜」页可以增删、改排法、调顺序）：

| id     | 游戏           | 排法     |
| ------ | -------------- | -------- |
| jet    | Jugaad Jet     | 最高分   |
| sadak  | Sadak Rush     | 最快用时 |
| carrom | Carrom Adda    | 最快用时 |
| chakka | Chakka Champs  | 最高分   |
| bhoot  | Bhoot Bhagao   | 最高关   |
| shaadi | Shaadi Sajao   | 最高关   |
| bazaar | Bazaar Jodi    | 最高关   |
| qila   | Qila Guard     | 最高关   |
| bagh   | Bagh Bachao    | 最高关   |
| kancha | Kancha Blast   | 最高关   |
| jod    | Laddu Jod      | 最高关   |
| blocks | Rangoli Blocks | 最高分   |

## 接口

### `GET /v1/records`（公开）

```json
{ "games": [{ "id": "jet", "by": "score" }, …], "topN": 10 }
```

### `GET /v1/records/:game`（公开；带 token 多返回 `me`）

```json
{
  "game": "bazaar",
  "by": "level",
  "players": 128,
  "updatedAt": 1797999000000,
  "top": [
    {
      "rank": 1,
      "playerId": "12345678",
      "name": "Asha",
      "avatar": "🐯",
      "level": 4,
      "value": 42,
      "at": 1797990000000,
      "isMe": false
    }
  ],
  "me": { "rank": 17, "value": 23, "registered": true }
}
```

- `me`：带 token 时才有。游客 `registered: false`、`rank: null`；没玩过 `value: 0`、`rank: null`。
- 不在榜单里的游戏返回 404 `NOT_FOUND`。
- 前 N 名服务端缓存 `LEADERBOARD_CACHE_SEC` 秒（默认 60）；`me` 每次现算；自己刚进前 N 名而缓存还是旧的时，立刻重读。

## 设置（`app_settings` key = `records`，后台「记录榜」页）

```json
{ "games": [{ "id": "jet", "by": "score" }], "topN": 10, "spendStopAt": 1798050600000 }
```

- `spendStopAt`：阳光消耗榜停止结算的时间（ms；0 = 没停）。过了这个时间，只会补停止前还没结算的那一期（周榜只算到这个时间），之后不再结算、不再发奖。**线上（2026-12-22 用户要求直接取消）设为 2026-12-20 18:30 UTC**：停止前的日榜和周榜都已结算过，所以不会再发任何奖励。
- 迁移 0028 把它设成**跑迁移当天（印度时间）结束**，后台可以改或取消。

## 大厅

- 每行右边写成绩：`Stage 65` / `Chapter 3` / `85 runs` / `14,470` / `4:07` / 赛车 `0:57.42`，不写 `Lv`（免得看成玩家等级）。名字最多 10 个字，超出用 `…`。
- 首页：电脑端在横幅右侧（原消耗榜位置，展开，顶部切换游戏）；手机端在横幅下面，和任务大厅同一行各占一半，点开弹窗（用户 2026-12-22 定）。
- 游戏页顶条（全屏条；手机退出全屏后在返回按钮旁边）：一个奖杯加我的名次（`#8`；游客写 `Top 10`），点开看前 10 名（`RecordTop10`：前三名站领奖台，其余一行只有名次、头像、名字、成绩，我的成绩只出现一次），游客在里面注册（用户 2027-01-01 定，换掉原来的 Sun 说明）。上榜的注册玩家不到 10 个（`PEEK_MIN_PLAYERS`）的游戏只显示自己的最好成绩、不能点，人够了自动出榜。
- 点开前 10 名时游戏暂停；关掉后仍然停着，玩家自己点「Resume」才继续（用户 2027-01-02 定）。停在结算面板上时不用点。
- 游戏页下面：完整的榜，只在 768px 以上的屏幕有。
- **第一局结束之前，游戏页不请求 `/v1/records*`，也不下载榜的脚本**（电脑上退出全屏也算，因为那时才看得到下面的榜）。手机上游戏下面的内容是隐藏的，那里的榜不挂载。
- 一局结束（SDK `play end` 返回 `best`）后大厅发 `k24:play-end` 事件，顶条和记录榜刷新；顶条第一次出现、名次变好时弹一下，不另外弹提示。
- 代码：`apps/lobby/lib/records.ts`、`lib/round-record.ts`、`components/RecordBoard.tsx`、`components/RecordBoardSlots.tsx`（首页）、`components/RecordPeek.tsx`、`components/RecordTop10.tsx`、`components/GameRecordBoard.tsx`（游戏页）。

## Sun 说明放在哪

「Sun 只能在游戏里用，没有现金价值，不能提现」只写在页脚、充值页、兑换窗口和 Sun 不够的窗口。游戏界面（加载画面、顶条）不写（用户 2027-01-01 定）。
