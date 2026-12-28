# 节日活动·砸金蛋

- 主写：节日活动线程（分支 `claude/project-thread-n989hd`）　依赖：经营核心 v2（`plays` 表、`grantReward` 的流水写法）、任务大厅（`user_marks`）
- 迁移：`0030_festival.sql`（只新增表 `festival_draws`）
- 默认关。关着时 `/v1/promo` 里 `festival.active = false`，大厅不渲染入口，其他页面和接口不受影响。
- 第一期只有阳光奖。头像框、实物奖以后加（`kind` 字段已留）。

## 规则（settings key `festival`，后台「节日活动」页）

| 参数              | 默认       | 说明                                                                                                                                                  |
| ----------------- | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `enabled`         | false      | 总开关                                                                                                                                                |
| `eventId`         | `egg-1`    | 这一期的编号。换编号后次数、库存、记录都从头算                                                                                                        |
| `startAt/endAt`   | 0          | 起止时间（毫秒，**服务器时间**；后台按印度时间填）。0 = 不限                                                                                          |
| `playsPerHammer`  | 3          | 每玩完几局得一把锤子                                                                                                                                  |
| `videosPerHammer` | 5          | 每看完几条任务大厅的视频得一把锤子。0 = 看视频不给                                                                                                    |
| `freeHammers`     | 0          | 每天白送几把                                                                                                                                          |
| `hammersPerDay`   | 3          | 每人每天最多砸几次（印度时间 0 点重置）                                                                                                               |
| `registeredOnly`  | true       | 只有注册账号能砸                                                                                                                                      |
| `oneDevice`       | true       | 同一台设备每天只有一个账号能砸（比对 `user_marks` 的设备摘要，最近 30 天）                                                                            |
| `dailyBudget`     | 20,000,000 | 全站每天最多发多少阳光。超了以后只出保底奖。0 = 不限                                                                                                  |
| `prizesPerDay`    | 1          | 每人每天最多中几个实物/线上奖品（加起来算）。中满后当天只出保底阳光；阳光奖不限。0 = 不限                                                             |
| `ipPrizes`        | 2          | 同一个 IP（IPv6 按 /64）最多中几个实物/线上奖品，换账号也算。中满后只出保底阳光。0 = 不限。记号存在 user_marks（kind=ip，值带 fz: 前缀，HMAC 后的值） |
| `ipPrizeDays`     | 2          | 这个 IP 最后一次中奖品后过几天，计数清零重新算                                                                                                        |
| `testIds`         | []         | 测试账号（玩家 ID）。活动关着、没到时间也能看到入口并真的砸                                                                                           |
| `prizes`          | 5 档       | `{ id, nameEn, nameHi, kind: "sun", amount, pct, stock, big }`，1–12 个                                                                               |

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

## 实物奖（迁移 `0031_festival_claims.sql`）

奖品的 `kind` 可以是 `sun`（阳光，自动进钱包）或 `item`（实物）。

- 实物奖必须限量（`stock ≥ 1`）、必须有英文名，`amount` 固定 0；奖池里仍要有至少一个**不限量的阳光奖**当保底。
- 只有 `kind = "item"` 才按实物处理。名字写成"手机"但 `kind` 是 `sun` 的老数据仍然只发阳光，`claimId` 为 `null`。
- 砸中实物：钱包不变、不写流水、不占每日阳光预算；同一批里写 `festival_draws` 和一条 `festival_claims`（id 相同，绑定账号，不能转给别人，没有可转手的兑换码）。库存出完后落到保底阳光奖。
- 状态：`pending`（等玩家填地址）→ `submitted`（已填，等发货，还能改）→ `shipped`（已发货，可带运单号）或 `rejected`（拒绝，可带原因）。发货或拒绝后玩家不能再改地址；后台可以退回 `submitted`。
- 玩家注销账号时，收货信息清空，没发货的记录改成 `rejected`。后台审计日志只记动作和状态，不记收货信息。

### 玩家接口（要登录 token）

- `POST /v1/festival/draw` 的返回多一项 `claimId`（中实物时是领奖记录 id，否则 `null`）。
- `GET /v1/festival` 多两项：`pendingClaims`（等填地址的条数）、`openClaims`（没完结的，加上 14 天内发货或拒绝的）。**活动没开时也返回这两项**。
- `GET /v1/promo` 的 `festival.testers`：活动已开始过且奖池里有实物时，活动关了也为 `true`，大厅据此再问一次 `/v1/festival`，有 `openClaims` 的人入口留着，点开只有「我的奖品」。所以实物没发完之前，不要把实物奖从奖池里删掉。
- `GET /v1/festival/claims` → `{ items: [{ id, eventId, prizeId, prizeEn, prizeHi, status, name, phone, line1, line2, city, state, pin, tracking, note, at, submittedAt }] }`
- `POST /v1/festival/claims/:id/address`，body `{ name, phone, line1, line2?, city, state, pin }` → `{ ok: true, status: "submitted" }`；已发货或已拒绝 → `{ ok: false, reason: "locked", status }`；别人的记录 404；格式不对 400。每人 10 分钟最多 20 次。

### 后台接口

- `GET /v1/admin/festival/claims?status=&limit=` → `{ items, counts }`（带玩家 ID、昵称）
- `PUT /v1/admin/festival/claims/:id`，body `{ status?: "shipped" | "rejected" | "submitted", tracking?, note? }`。没有地址的不能标记发货。

### 线上奖品（`kind = "digital"`，会员月卡、话费充值等）

和实物走同一张表、同一套状态和接口，不需要新迁移，区别只有玩家填的内容：

- 规则同实物：必须限量、要有名字、不进钱包、绑定账号。
- `POST /v1/festival/claims/:id/address` 的 body 换成 `{ account, remark? }`（account 3–120 字，remark 最多 120 字）。服务端按这条记录对应的 `festival_draws.kind` 决定按哪种格式校验。
- 存储：`account` 存在 `name` 列，`remark` 存在 `line1` 列，其余地址列为空。领奖记录接口多返回一项 `kind`（`item` 或 `digital`，取自 `festival_draws.kind`）。
- 后台发放后把状态改成 `shipped`；`tracking` 可以填兑换码，玩家在「我的奖品」里看得到。

## 12-26 补充：游戏页入口、恭喜中奖、兑奖链接、游客、首局给锤子

- **入口**：除了首页 logo 旁，每个游戏页的游戏框上面那一行也有金蛋入口（`GameStage`）。那一行全屏时整行收起。12-28 起进游戏默认全屏，全屏时的位置：游戏主页和一局结束时是画面右上方的大金蛋，玩的时候收进最顶上的窄条，不盖在游戏上。玩完一局（`k24:play-end`）大厅立刻重新问一次 `/v1/festival`，红点马上更新。
- **恭喜中奖**：砸中后屏幕正中弹出贺卡（挂在 `document.body`），标题 `Badhaai Ho!` / `बधाई हो!`，下面写 `You won:` 和具体奖品。
- **兑奖链接**：奖品多一项可选的 `claimUrl`（空，或 `https://` 开头、最长 300 字）。公开的奖品表里不带；只在 `POST /v1/festival/draw` 的 `prize.claimUrl` 和 `GET /v1/festival/claims` 每条的 `claimUrl` 里给中奖的人。配了链接时贺卡上的「Claim Now / इनाम लें」打开它（新标签页）；没配时，实物和线上奖品的按钮打开站内填写表单。
- **游客**：`registeredOnly` 的默认值改成 `false`（游客不注册也能砸，不为游客另加限制，大奖发放时人工审核）。已保存过设置的环境以保存的值为准。
- **首局给锤子**：新设置 `firstPlayHammer`（默认 `true`）。开着时当天玩完第 1 局给 1 把，之后每 `playsPerHammer` 局再给 1 把（`playsPerHammer = 2` 就是第 1、3、5 局）；`playsPerHammer` 的默认值改成 2。`GET /v1/festival` 多返回 `firstPlayHammer`。

- 「我的奖品」每行右边有小按钮：没兑换是金色 Claim（配了兑奖链接就跳链接，没配就开站内表单）；填过资料等后台处理显示 Under review；后台标记已发放后变灰色 ✓ Claimed，点不了。点链接不算兑换完成，只认后台的「标记已发放」。

## 12-27 补充：六个金蛋

- 弹窗里摆六个金蛋，玩家挑一个砸。中什么奖仍由服务器定；揭晓时砸的那个亮着放真正中的奖，其余五个暗色放奖池里别的奖（大奖、实物在前，不够六种就循环），只是展示。
- 揭晓 1.5 秒后再弹恭喜贺卡。弹窗里不再有「奖品和概率」列表。

## 12-27 补充：砸蛋次数怎么得

用户定的规则（都能在后台改）：

| 来源                                                                                                                         | 设置项                                   | 默认  |
| ---------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- | ----- |
| 玩游戏：每 `playsPerHammer` 局 1 把（一局至少 `economy.minPlaySec` 秒），每天最多 `playHammersPerDay` 把（含首局先给的那把） | `playHammersPerDay`                      | 5     |
| 看视频：每看 `videosPerHammer` 条 1 把，每天最多 `videoHammersPerDay` 把                                                     | `videosPerHammer` / `videoHammersPerDay` | 1 / 3 |
| 转发：每天第一次给 `shareHammers` 把                                                                                         | `shareHammers`                           | 2     |

- 各来源加起来仍受 `hammersPerDay`（默认 10）限制。上限填 0 = 不限；`shareHammers` 填 0 = 转发不给。
- `POST /v1/festival/share`：玩家点了转发（弹窗里的 Share 按钮，或游戏分享面板里任一按钮）。转没转出去验证不了，只认点击。每天记一次，记号存 user_marks（kind=dev，值 `fz-share:<期>:<天>:<账号>`）。返回和 `GET /v1/festival` 一样。
- `GET /v1/festival` 多了 `playHammersPerDay`、`videoHammersPerDay`、`minPlaySec`、`shareHammers`、`shared`、`canShare`；某一项到上限后对应的 `playsToNext` / `videosToNext` 为 0。

## 12-27 补充：未砸中展示奖品

- 设置项 `festival.showcase`：最多 20 条 `{ kind: 'gift' | 'sun', nameEn, nameHi, amount }`（礼品要有英文名，阳光要有数量），默认空。后台「节日活动」奖池下面的「未砸中展示奖品」表格里填。
- `GET /v1/festival` 带回 `showcase`。大厅揭晓时：砸的那个蛋放真正中的奖；其余五个从这张表里随机挑（不够五条就循环），表空着时放奖池里别的奖。
- 只管展示，不影响中奖结果和概率。只应填玩家真的能中到的奖品。

## 12-27 补充：继续砸、话费填手机号

- 贺卡上的按钮：还有锤子时是「Smash again (N left)」，接着砸；锤子用完但今天还能再拿（玩游戏、看视频、转发任一项没到上限）时是「Get more hammers」，回到金蛋那页；今天都拿满了才是「OK」。锤子当天有效，不跨天累积。
- 话费充值类的线上奖品（名字里带 recharge / top-up / रिचार्ज）：填写页的账号栏变成手机号栏，栏前固定显示 +91，玩家只填后面 6–9 开头的 10 位（粘贴进来的空格、+91、91、0 前缀自动去掉），保存到 `account` 时统一是 `+91XXXXXXXXXX`；Bitrefill 发放遇到已带 + 的号码原样使用，不会重复加。下面有英语、印地语小字：目前支持 Jio，其他运营商不保证充值成功。这是大厅里的检查，服务端仍按普通账号文字收。

## 12-28 补充：WhatsApp 转发、不用填资料的奖品

- 弹窗里的转发按钮改成 WhatsApp 按钮，直接打开 `https://wa.me/?text=…`，不再用系统分享面板。次数规则不变。
- 线上奖品里只有话费充值类要填资料（手机号）；其他线上奖品贺卡上没有填写按钮，「我的奖品」里显示「不用填，会发到这里」，配了 `claimUrl` 的给链接按钮。实物仍要填收货地址。
- `pendingClaims`（入口红点）只数还要玩家动手的：话费、实物、配了链接的。
- 弹窗里的「怎么得锤子」说明默认收起，点标题展开。
