# 广告像素、归因与埋点

大厅（sunqq.app）对接 Meta（Facebook/Instagram）、Google（GA4 + Google Ads）、TikTok 的广告数据。
代码：大厅 `apps/lobby/lib/track.ts`、`components/Tracking.tsx`；服务端 `services/sun-api/src/tracking.ts`；
后台「投放数据」页 `apps/admin/src/pages/Tracking.tsx`；迁移 `0021_tracking.sql`。

## 怎么开

1. 运营后台 → 投放数据 → 像素与回传设置：填像素 ID，勾「开启广告像素」，保存。大厅 1 分钟内生效。
   - Meta 像素 ID：事件管理工具 → 数据源 → 像素（纯数字）。
   - GA4 衡量 ID：GA4 管理 → 数据流 → 网站（G-XXXX）。**建议在“增强型衡量”里关掉“基于浏览器历史记录事件的网页变化”**，页面浏览由大厅自己发（竞猜页不发）。
   - Google Ads：工具 → 转化 → 新建网站转化，选“手动用代码”，拿到 AW-ID 和转化标签（注册必建，兑换/玩满 3 局可选）。
   - TikTok 像素代码：事件管理 → 网站像素。
2. 服务端回传（推荐，广告拦截插件和 iOS 限制拦不住）：在 Cloudflare 的 sun-api Worker → 设置 → 变量和机密 里加密钥：
   - `META_CAPI_TOKEN`：事件管理工具 → 像素 → 设置 → Conversions API → 生成访问令牌
   - `TIKTOK_EVENTS_TOKEN`：TikTok 事件管理 → 像素 → 设置 → Events API → 生成访问令牌
   - `GA4_API_SECRET`：GA4 管理 → 数据流 → Measurement Protocol API secrets → 创建
     后台“服务端回传记录”会显示密钥是否已设、每次回传成功还是失败。
3. 联调：在后台填 Meta / TikTok 的“测试事件代码”，服务端回传只进平台的“测试事件”页；测完清空。

## 投放链接怎么写

落地链接带 UTM，后台按 `utm_source` + `utm_campaign` 出报表：

```
https://sunqq.app/game/chakka?utm_source=facebook&utm_medium=paid_social&utm_campaign=diwali_cricket&utm_content=v3_chai
```

- Meta 可以在广告的“网址参数”里填 `utm_source=facebook&utm_medium=paid_social&utm_campaign={{campaign.name}}&utm_content={{ad.name}}`。
- TikTok：`utm_source=tiktok&utm_medium=paid_social&utm_campaign=__CAMPAIGN_NAME__&utm_content=__CID_NAME__`。
- Google Ads 开自动标记（gclid）即可；没写 utm_source 时按 gclid / fbclid / ttclid 自动判成 google / facebook / tiktok。
- 玩家分享出去的链接自动带 `utm_source=share&utm_medium=whatsapp|telegram|copy|native`。
- 没有任何参数时按来源网站判断（google 自然搜索记 google/organic，其他网站记 referral），都没有记 direct。

## 记了哪些事件

| 事件                                              | 谁记              | Meta                       | TikTok               | GA4 / Google Ads                 | 服务端回传 |
| ------------------------------------------------- | ----------------- | -------------------------- | -------------------- | -------------------------------- | ---------- |
| 页面浏览                                          | 大厅              | PageView                   | page                 | page_view                        | —          |
| first_open 新访客（每台设备一次）                 | 大厅              | —                          | —                    | —                                | —          |
| game_start 游戏加载好                             | 大厅              | ViewContent                | ViewContent          | game_start                       | —          |
| real_play 真的在玩（打飞机、弹珠）                | 大厅              | PlayedGame（自定义）       | —                    | played_game                      | —          |
| game_over 一局结束                                | 大厅              | —                          | —                    | level_end                        | —          |
| howto_done 关掉玩法说明（新玩家）                 | 大厅              | —                          | —                    | —                                | —          |
| step_play 开始第一局（新玩家）                    | 大厅              | —                          | —                    | —                                | —          |
| step_move1 / step_move5 走完第 1 / 5 步（新玩家） | 大厅              | —                          | —                    | —                                | —          |
| engaged 玩满 3 局                                 | 大厅              | PlayedThreeGames（自定义） | —                    | engaged_player + Ads 转化        | ✅         |
| share 分享                                        | 大厅              | Share（自定义）            | —                    | share                            | —          |
| sign_up 注册/游客升级                             | **服务端** + 像素 | CompleteRegistration       | CompleteRegistration | sign_up + Ads 转化               | ✅         |
| redeem 兑换 Key                                   | **服务端** + 像素 | RedeemKey（自定义）        | SubmitForm           | earn_virtual_currency + Ads 转化 | ✅         |

- 新玩家漏斗（howto_done → step_play → step_move1 → step_move5）只统计每台设备第一款打开的游戏，每步一次，只进自己的报表，不发广告平台。step_* 目前只有克朗棋报。
- 像素和服务端回传用同一个事件 ID（注册 `signup-<账号ID>`，兑换 `redeem-<兑换编号>`），平台自动去重。
- 回传给平台的用户标识是账号 ID 的 SHA-256、IP、浏览器 UA、点击 ID（fbc/ttclid）和像素 cookie（_fbp/_ga/_ttp）；不发昵称、手机号、邮箱、余额。
- **竞猜游戏（Prediction 分类）页面不发任何像素事件**，避免广告账户被判成博彩站。
- 建议在 Meta 用 CompleteRegistration、在 Google Ads 用“注册”转化做优化目标；量大以后可以改用“玩满 3 局”，更接近留存。

## 广告新玩家直接开打

从广告点进打飞机、弹珠（网址带 `utm_id`，或 `utm_medium` 以 paid / cpc 开头）、还没过第 1 关的玩家，加载完跳过菜单直接进第 1 关。
大厅在游戏地址上加 `auto=1`（`lib/game-frame.ts`），游戏里见 `games/_kit/src/autorule.ts`。

- 玩家动手之前游戏自己做示范：打飞机的飞机左右飞，每 25 秒从头来过；弹珠的瞄准线左右移，不发射。这段时间不算开局：不扣开局费，不进「点开始」、`plays` 和玩完局数。
- `real_play`（Meta 自定义事件 **PlayedGame**）：打飞机是这次打开累计操控飞机满 3 秒（按真实时间，不按游戏内的帧时间：手机掉帧时后者会少算），或第一次动手后又在前台待满 10 秒；弹珠是这次打开发射满 2 回合（点一下就会发射，要等弹珠落完才能再发，误点到不了 2 次）。每次打开最多一次，只加载、只看示范、只点一下都不算。菜单进来的玩家同样会报。

## 打开速度和停留时间

每次打开游戏页在 `game_visits` 记一行（迁移 `0036_game_visits.sql`，只留 90 天）。大厅 `lib/visit.ts` 报到 `POST /v1/visit`，
服务端 `src/visits.ts` 按 id 合并。只进自己的报表（后台「投放数据」→ 打开速度和停留），不发广告平台。

- `load_ms` 打开网页到游戏页加载好（和 game_start、Meta 的 ViewContent 同一时刻）；`ready_ms` 到菜单出来、能玩了；`play_ms` 到第一次点开始。没走到是 NULL。
- 从浏览器开始打开网页算起，不含在 Facebook 里点广告到浏览器开始跳转那一小段。站内跳转进来的（`landing = 0`）从进入游戏页算起，不算进打开秒数。
- `stay_ms` 是页面在前台的时间，切到后台不算。App 直接杀掉页面时收不到离开事件，这时只能知道至少待到 10 / 30 / 60 秒中的哪一档，所以停留可能偏短。
- `ad_id` 是网址里的 `utm_id`：真实投放时 Meta 会带上，审核抓取没有，报表勾「只看广告点击」就是按它筛。
- 网页脚本还没跑起来就走的人记不到。

## 归因口径

- 浏览器记最近一次带来源的落地（90 天有效）。服务端把账号的**首次来源**记进 `attribution`（只给 7 天内新建的账号记，老用户换设备不会被算到新广告上）。
- 网络慢时，第一次上报可能早于游客登录（没 token）或早于像素写好 `_fbp`。大厅每秒检查一次，拿到 token、等到 `_fbp` 后各补报一次；服务端在建档后 30 分钟内，只给同一次点击补上空着的浏览器 ID，来源和已有的 ID 不改。
- 游客打开大厅就有账号，注册是游客升级，账号 ID 不变，所以注册、兑换、消耗都能对到首次来源。
- `track_daily` 按印度时间每天 × 事件 × 来源 × 广告系列计数。后台“新用户消耗 Sun”= 这段时间新建档的账号到现在一共花了多少 Sun，用来比渠道质量。
- `conversion_log` 只留 14 天（每次定时任务清理）。

## 合规

隐私政策第 3、5、10 节已写明广告衡量像素和回传的数据。印度 DPDP 规则全面生效后若要求 cookie 同意弹窗，再加同意开关（像素在同意前不加载即可）。
