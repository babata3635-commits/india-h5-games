# 看广告换道具：每局先送，阳光买 1 次，再要看视频

- 主写：线程「做旧站看广告换道具」（分支 `claude/project-thread-b23pem`）　依赖：任务大厅（`tasks.md`，视频用它的）、经营核心 v2（`economy-v2.md`，每局的局号）
- 迁移：`0032_item_ads.sql`（表 `item_ads`）。合并前先在线上跑。
- 12-28 起**默认开**，名单是全部在线的闯关游戏；后台「道具广告」页可以关掉、改名单和次数（settings key `itemAds`）。
- 数量和难度怎么定的：`games/_kit/tools/adkit.ts` + 各游戏的 `tools/adkit.ts`（机器人演算）。

## 规则

用户 2026-12-28 定（取代 12-26 的「阳光只能跳关，其余都要看广告」）：送的用完后，每种道具每局**限用阳光买 1 次，之后要看视频**，复活也一样；**跳关必须看视频，而且前一关至少一颗星**。

| 项                 | 默认                         | 说明                                                                                                                                                |
| ------------------ | ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| 每局送几个         | 每款游戏写在代码里           | `makeBootScene({ freeKit })`。Laddu Jod、Qila Guard 各送 1 个 `extra_moves`；Jugaad Jet 不送补给箱，免费的 2 个炸弹开局就在手里（见下面）；复活不送 |
| 花阳光买           | 每种每局 1 次（`sunPerRun`） | 弹窗里左边「Watch video」、右边「Use ☀」，第一次两个都能选；买过后只剩看视频。0 = 只能看视频。服务端按最近一局没结束的局数订单                      |
| 看视频             | 看一条视频拿 1 次            | 视频是任务大厅里启用的那些（`tasks.videos`），按账号轮着放；看满 `min(视频时长, maxSec)` 秒才给                                                     |
| 每局最多看几次     | 3（`perRun`）                | 复活也算在里面，跳关不算。按局号（`plays.id`）在服务端数；游戏自己也数一遍，用完按钮变灰                                                            |
| 每人每天最多看几次 | 30（`perDay`）               | 印度时间 0 点重置。和任务大厅看视频的 30 次分开算                                                                                                   |
| 每条最多看多少秒   | 30（`maxSec`）               | 视频比这短就看完整条                                                                                                                                |
| 视频放不出来       | 每局白送 1 个                | `fallbackFree`。大厅试过所有视频都放不出来（被拦截插件挡、文件失效）时才用，不计入上面两个上限；0 = 拿不到道具                                      |
| 跳关               | 只能看视频                   | `POST /v1/spend` 买跳关返回 403。前一关 0 星时不能跳（第 1 关可以）；跳过的关记 0 星，所以不能连跳。星数在游戏本地存档里判断                        |
| 复活               | 每局最多 2 次                | 次数写在游戏里；没有办法再复活时不再问，直接结算                                                                                                    |
| 开局费             | 不变                         | 5,000 / 局                                                                                                                                          |
| 好友对战           | 不出现                       | 游戏在对战里本来就不显示道具                                                                                                                        |
| 难度               | 第 11 关起配套加一点         | 只在广告开着时（`adsOn()`）生效：Jod `tune.pad = 0.6`、Qila `tune.hp = 1.5`、Jet `tune.hp = 1.15`。前 10 关不动                                     |

**Jugaad Jet 的炸弹**（用户 2027-01-01 定，原来免费 3 个太多，玩家走不到看视频那一步）：每局开局手里 2 个，之后花 Sun 买一次给 1 个，看一条视频给 2 个。Garuda 战机仍比别的飞机多 1 个（3 个）。数值在 `games/jet/src/logic/world.ts` 的 `FREE_BOMBS`、`CRATE_GIVES`；没开广告时免费的也是 2 个。

「开了」的条件三个都要满足：总开关开、游戏在 `games` 名单里、任务大厅至少有一条启用的视频。任何一条不满足，道具和跳关都花阳光、不限次数（跳关仍要前一关有星）。

`POST /v1/spend`：超过 `sunPerRun` 返回 `DAILY_LIMIT` 带 `scope: "sun"`，大厅据此重新弹窗、只留看视频。

道具本身不经过服务端发放：看完视频，大厅告诉游戏「成功」，游戏当场生效（和花阳光买到后的处理一样）。没有流水，也没有 ticket。

## 设置（`PUT /v1/admin/settings/itemAds`）

```jsonc
{
  "enabled": true,
  "games": ["match3", "jod", "qila", "…"], // 游戏 id
  "sunPerRun": 1, // 0–20，每局每种道具能花阳光买几次
  "perRun": 3, // 1–20
  "perDay": 30, // 1–1000
  "maxSec": 30, // 5–120
  "fallbackFree": 1, // 0–5
}
```

## 接口（都要登录 token，游客也可以）

### `GET /v1/item-ads?gameId=`

大厅在游戏 `init` 时调用，结果转给游戏。

```jsonc
{ "on": false }
// 或
{ "on": true, "items": ["revive", "extra_moves", "skip_level", "hint", "reroll", "shield"], "adOnly": ["skip_level"], "sunPerRun": 1, "perRun": 3, "perDay": 30, "dayLeft": 28, "nextAt": 1766773800000 }
```

`items` = 这款游戏有价格的道具；`adOnly` 里的只能看视频（全局默认价的 hint / reroll / shield 也在里面，游戏用不到的不影响）。

### `POST /v1/item-ads/start`

```jsonc
// 请求
{ "gameId": "jod", "item": "extra_moves", "level": 12, "playId": "…", "skip": ["放不出来的视频 id"] }
// 响应
{ "adId": "…", "video": { "id", "url", "poster", "title", "link" }, "minSec": 30, "claimAt": 1766700030000, "dayLeft": 28, "runLeft": 3 }
```

错误：`403 FORBIDDEN`（没开）、`400`（这个道具不走广告）、`429 DAILY_LIMIT`（带 `scope: "day" | "run"`）、`404 NOT_FOUND`（`skip` 之外没有别的视频了）。限流：每个账号 10 分钟 90 次。

`playId` 只有属于这个账号、这款游戏、还没结束的局才算数；不带或对不上时不限每局次数（仍限每天）。

### `POST /v1/item-ads/claim`

```jsonc
// 请求
{ "adId": "…", "failed": false } // failed = 所有视频都放不出来，申请兜底
// 响应
{ "granted": true, "fallback": false, "dayLeft": 27 }
{ "granted": false, "reason": "too_soon", "waitMs": 4200 }
```

`reason`：`already`（领过）、`expired`（开始后超过 2 小时）、`off`（功能关了）、`unavailable`（兜底用完或没开）、`too_soon`、`limit`（次数用完）。

### `GET /v1/admin/item-ads/stats?days=7`

后台用：每天、每款游戏、每种道具看完多少次、白送多少个、多少人。

## 大厅和 SDK

- `WalletBackend.itemAds?(gameId)` → `ItemAdsInfo | null`；`SunHost` 只有在 `ui.watchItemAd` 也提供时才问。
- **没查到不等于没开**：`itemAds` 返回 null 才是没开；抛错（断网、服务器出错）时先让玩家进游戏，后台隔 1、4、15 秒各补查一次，查到了发 `itemAds` 消息给游戏。还没查到时玩家点了道具，当场再查（最多等 6 秒）；还是查不到就回 `error`（`ads_unknown`），游戏提示稍后再试，不扣 Sun。以前这种情况直接当没开，没注册的玩家点道具只看到注册提示、没有看视频的选项。
- 游戏 `init` 的结果多一个 `ads?: { items, perRun, adOnly?, sunPerRun? }`（旧大厅不带后两项，等于只能看视频）。游戏调用 `requestSpend(item, { level, sunUsed, adUsed })`：道具在 `ads.items` 里时，扣费弹窗多一个 `prompt.ad`，`ui.confirmSpend` 可以返回 `'ad'`；选了看视频、或道具在 `adOnly` 里，就 `ui.watchItemAd(req)` 放视频，返回 `ok | cancelled | limit | error`。成功时 `SpendOkResult = { ticket: '', orderId: '', balance, ad: true }`，余额不变。
- 放视频时大厅发的 `pause` 带 `{ quiet: true }`：游戏除了暂停还要静音（`_kit` 的 `Sfx` 已处理），`resume` 时恢复。
- 大厅视频层：`apps/lobby/components/ItemAdModal.tsx`（看满自动给、中途离开有提醒、放不出来自动换一条）。详情页的道具价格条在广告模式下标 Sun 价加「once, then watch a video」，跳关只标「Watch a video」。
- `gameOver` 多带 `won`（这一局过没过关）。大厅据此给 `POST /v1/plays/end` 传 `cleared`，线上才有真实通过率可看（以前一直是 0）。

## 游戏怎么接（`games/_kit/src/sdk.ts`）

```ts
// BootScene
makeBootScene({ gameId: 'jod', freeKit: { extra_moves: 1 }, … });

// 用道具：和以前一样
if (canGet('extra_moves')) offer();       // 送的还有，或者还能看广告
const r = await spend('extra_moves');     // 先用送的（不问大厅），用完由大厅弹窗选阳光或视频
if (r === 'error') toast(this, spendError('extra_moves'));

// 花 Sun 和看视频给的数量不同：带上 gives（弹窗在按钮上标 +1 / +2），按 via 发
const { r, via } = await spendVia('extra_moves', undefined, { sun: 1, ad: 2 });
```

- `payEntry()` 开新一局时自动重置送的数量和已看次数（`newRun()`）；刷新页面不重置（存在 `adrun:<gameId>`）。
- `itemChip` / `spendButton` 自动显示「Free ×N」、Sun 价或「▶ Ad」，没得拿时变灰。
- 跳关按钮：`canSkip(stage, starsOf)` 判断前一关有没有星。
- 难度配套：`if (adsOn() && stage > 10) tune.xxx = …`，数值来自 `tools/adkit.ts` 的演算。
- 本地调试：游戏地址加 `?ads=1`（全部道具）或 `?ads=extra_moves,revive`，SDK 的模拟模式会用一个确认框代替视频。
