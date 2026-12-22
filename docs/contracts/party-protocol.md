# 好友房间（实时对战）协议

sun-api 用 Cloudflare Durable Objects（类 `PartyRoom`，绑定 `PARTY`）实现，一个房间码一个实例。
代码：`services/sun-api/src/party/`（规则在 `core.ts`，可单测）；游戏端 `games/_kit/src/party.ts`、`partyui.ts`。

## 接入一款新游戏

- 比分类：在 `services/sun-api/src/party/games.ts` 实现 `RaceRules`（给定种子完全确定的纯逻辑：create / apply / score / over），加进 `PARTY_GAMES`。
  游戏里 `registerParty({...})`、菜单放 `openFriendsBattle(scene)` 按钮、菜单 create 开头 `autoJoin(this, roomFromUrl())`，
  对局场景 `init({ party: true })` 时用 `getParty().follow(cb)` 收 `race:*` 消息，每步发 `{ t: 'place', n, mv }`。参考 `games/blocks`。
  已接：blocks、shaadi（`games/shaadi/src/logic/race.ts`，mv = `[0,from,to]` 拖动 / `[1,cell]` 点生成器 / `[2,slot]` 交订单 / `[3,cell]` 卖）。
- 报分类（动作 / 益智 / 塔防，服务器不重放）：`PARTY_GAMES` 里加 `scored(perSec, base)`（分数上限 = base + perSec × 已用秒数，按 game_limits 放宽一倍），
  游戏对局场景 `create` 里 `data.party` 为真时 `startRace(this, { onStop, barY })`，用 `race.seed` 布置关卡，分数变了 `race.report(score)`，
  自己结束了 `race.finish(score)`；计时条、对手分数、倒计时、结算、再来一局都在 kit 叠加场景 `Race`（`games/_kit/src/race.ts`）里。
  连闯关（解完一关重启场景进下一关）用 `continueRace` 接着用原来的比分层、`raceLevelAt(seed, step, from, to)` 挑关。
  关卡菜单游戏（stageui）在 DEF 里加 `party: true`，塔防（tdui）同样。参考 `games/kancha`（无尽）、`games/diya`（连闯关）、`games/qila`（塔防）。
  已接：kancha、jod、bazaar、bhoot、jet、sadak（无尽）、gaon（对战专用参数 raceParams）、chakka（Super Over）、runner、match3、cricket、diya、rang、qila、bagh。
- 轮流出手类（服务器跑规则，`turns`）：在 `games.ts` 实现 `TurnRules`（create / turn / over / play / bot / results），
  例：`services/sun-api/src/party/carrom.ts`（Carrom Adda，2 人，服务器跑物理和判定，超时 / 掉线用 AI 代打）。
- 不接：竞猜游戏（不主动推广）。

## 入场券

大厅（登录 token）`POST /v1/party/ticket` → `{ ticket, expiresAt, playerId, name }`，15 分钟有效。
游戏通过 SDK `SunSDK.partyTicket()`（消息 `khelo24:party`）向大厅要，不直接拿登录 token。票里只有公开玩家 ID 和昵称。

## HTTP

| 接口                                        | 说明                                                                    |
| ------------------------------------------- | ----------------------------------------------------------------------- |
| `POST /v1/party/rooms` `{ ticket, gameId }` | 建房，返回房间概况 `{ code, gameId, kind, status, host, players, max }` |
| `GET /v1/party/rooms/:code`                 | 房间概况（公开）。不存在 / 过期 404 `ROOM_NOT_FOUND`                    |
| `GET /v1/party/rooms/:code/ws?ticket=…`     | WebSocket。Origin 必须在 ALLOWED_ORIGINS 里                             |

没绑定 `PARTY` 时返回 503 `PARTY_UNAVAILABLE`。房间码 6 位（不含 0/O/1/I/L），没人在线 30 分钟或建房 6 小时后作废。

## WebSocket 消息（JSON）

客户端 → 服务器：`ping`、`opts {duration|tokens}`（房主）、`start`（房主，也用于再来一局）、`leave`、`emote {e: 0..7}`、
turns：`turn {seq, mv}`（轮到自己时出手）、`aim {seq, a}`（瞄准同步，只转给对手，限频）；
race：`place {n, mv}`（服务器重放的游戏）或 `score {score, over?}`（报分类，至少隔 250ms，over 表示自己结束）；ludo：`roll`、`move {token}`、`back`（托管中的玩家点了屏幕，拿回座位）。

服务器 → 客户端：`room`（成员、状态、选项、上局结果）、`pong {now}`、`emote {pid, e}`、`error {code}`，
race：`race:start {seed, round, startIn, endIn, moves, scores}`（重连时 moves 是自己已走的步）、`race:score {pid, score, over}`、
`race:reject {n, moves}`（步不合法：按 moves 重建棋盘）、`race:end {results}`；
turns：`turn:sync {round, seq, seats, state}`、`turn:move {seq, seat, mv, state}`（state = 这一步之后的局面，客户端播完动画后以它为准）、
`turn:turn {seq, seat, left}`、`turn:aim {seat, a}`、`turn:seat {seat, bot}`、`turn:end {results}`；
ludo：`ludo:sync {round, seq, seats, state}`（state 不含随机数）、`ludo:act {seq, a: roll|move|pass, color, die?, token?}`、
`ludo:turn {seq, color, phase, left}`、`ludo:seat {color, bot}`、`ludo:end {results}`。

规则要点：骰子由服务器掷；没子可走 / 第三个 6 服务器直接 pass；超时（掷骰 15 秒、走子 12 秒）服务器代走，连续 2 次转托管；
掉线马上托管，回来自动接回。托管中玩家点屏幕（`back`）或自己掷骰/走子即拿回座位；正轮到他时回合时间补回正常长度。
客户端落后（切到别的窗口后回来，消息攒了一堆）时不补放动画，直接跳到最新局面。好友对战不用 Sun 道具、不计段位。

## 分享

游戏 `SunSDK.share({ kind: 'room' | 'score', room?, score?, detail? })` → 大厅分享面板（`components/ShareSheet.tsx`）。
链接 `/r/<slug>?room=…&by=…` 或 `?score=…`，落地页（edge 路由 `app/r/[slug]/route.ts`）输出 Open Graph 预览（图在 `public/og/<slug>.jpg`）再跳到游戏页。
Telegram：设了 `NEXT_PUBLIC_TG_APP`（如 `khelo24bot/play`）后分享 Mini App 链接 `t.me/<bot>/<app>?startapp=<slug>_<CODE>`，
`components/TelegramBridge.tsx` 处理打开后的跳转。
