# 新人奖励、游客限制和弹窗广告

后台「运营设置」页改，存在 sun-api 的 `app_settings` 表（迁移 `0020_app_settings.sql`，key → JSON）。
表里没有的字段用默认值（`services/sun-api/src/settings.ts` 的 `DEFAULTS`）。

## 新人奖励

| 设置 `bonus`        | 默认  | 说明                                                                                  |
| ------------------- | ----- | ------------------------------------------------------------------------------------- |
| `guestStart`        | 10000 | 游客第一次启动游戏送（每个账号一次）                                                  |
| `register`          | 20000 | 注册送：游客升级成注册账号或直接新注册（每个账号一次）                                |
| `perIpPerDay`       | 3     | 同一个 IP 每天最多发几次，两种奖励分开算（IPv6 按 /64）                               |
| `pwSignupPerDevice` | 2     | 同一台设备（浏览器）一共最多用用户名（ID+密码）建几个号，0 = 不限；谷歌/邮箱/手机不限 |
| `pwSignupPerIp`     | 0     | 同一个 IP（IPv6 按 /64）每天最多用用户名建几个号，0 = 不限                            |

- 用户名注册超限时 `/auth/password/register` 回 429 `SIGNUP_LIMIT`。设备 = 大厅发来的 `dev` 摘要
  （lib/device-digest.ts）；注册成功时在 `user_marks` 记一条 `kind='dev'`、值为 HMAC(`signup-dev|<dev>`) 的标记，
  数标记条数，不过期。已登录账号加密码登录方式不算建号。

- `POST /v1/bonus/guest-start`（要 token）：游客领见面礼。回 `{granted:true, amount, balance}` 或
  `{granted:false, reason}`，reason ∈ `already` `ip_limit` `disabled` `not_guest`。大厅每台设备只问一次
  （localStorage `k24_guest_bonus`）。
- 注册奖励在登录接口（`/auth/password/register`、`/auth/otp/verify`、`/auth/google`）的返回里：`bonus`
  字段，格式同上；不是新账号/升级时为 `null`。登录已有账号（游客余额并入）不发。
- 账本：`type = 'bonus'`，`ref = guest-start:<userId>` / `register:<userId>`（UNIQUE 保证只发一次），
  被封禁的账号不发。
- 已知漏洞：注销后用新号重新注册、换 IP 清缓存，可以多领；IP 上限只是挡批量。

## 游客注册提示（大厅 `apps/lobby/lib/guest-gate.ts`）

不注册也能一直玩。提示里说明不注册没有道具，进度和等级不保留，可以一键注册，或点"继续以游客身份玩"。

- 按关卡、按时长这两种会自己弹，后台「自动弹窗」开了才弹（见下），默认关。
- 有关卡的自研游戏：通关第 2 关后提示，每次进游戏最多一次。过了第 2 关之后（不管弹没弹），游客用道具（花 Sun）要先注册。
- 所有自研游戏：游客要花 Sun 时余额不够 → 提示注册（不直接弹兑换窗口），也可以点"我有 Sun Key"去兑换。
  注册并关掉"保存 ID"窗口后，游戏那次扣费自动重试；选择继续当游客就取消这次扣费。
- 外部游戏（GameMonetize）：每款累计玩 5 分钟后提示，每次进游戏最多一次。
- 一键注册：大厅自动生成 8 位密码，用 `POST /v1/auth/password/register` 建号，然后显示 ID 和密码让玩家保存。

## 注册好礼按钮（过关面板）

用户 12-28 定：游客过第 2 关、之后每过两关，结算面板「下一关」下方出现一个会动的注册按钮。后台「运营设置」里单独开关。

| 设置 `signupBadge`         | 默认   | 说明                                                                                             |
| -------------------------- | ------ | ------------------------------------------------------------------------------------------------ |
| `enabled`                  | false  | 开关                                                                                             |
| `every`                    | 2      | 每过几关出现一次（1–50）；没有关卡的游戏按玩完的局数算                                           |
| `look`                     | gift   | `gift` 红色礼盒、`neon` 霓虹跑灯、`ticket` 绿色礼券、`rotate` 轮着出                             |
| `textHl` `textEn` `textHi` | 见代码 | 按钮上的字，每句最多 32 字；清空 = 默认                                                          |
| `link`                     | 空     | 点击在新窗口打开的网址（https）；空 = 注册 SunQQ 账号                                            |
| `subHl` `subEn` `subHi`    | 空     | 第二行小字，每句最多 32 字；空 = 不显示。默认不写送多少 Sun，怕被广告平台判违规（用户 12-30 定） |

- 第二行里的 `{sun}` 换成 `bonus.register`（真正会发的数）。它是 0 又没填 `link` 时按钮不出现。填了 `link` 时我们发不了 Sun，带 `{sun}` 的第二行不显示。
- 没填 `link` 时，点了先出注册说明（金额、条款、一键注册），不直接建号，防误点。
- 只给游客看。开着又没填 `link` 时不再弹"过第 2 关"的整屏注册提示（不会同时出现两个注册提示）；游客用道具要先注册、
  Sun 不够时的提示照旧。关掉后整屏提示弹不弹看 `popups.guestGate`。
- 填了 `link` 就是商家广告：还有 `advertiser`（商家名）、`showToRegistered`（默认 true，注册用户也看）、`pixel`（商家像素），按钮角上标 Ad，见 promo-stats.md。
- 位置由游戏报：`corner` 消息的 `under`（`games/_kit/src/panelcorner.ts` 自动从面板里找最下面那颗按钮算出来）。
- 样式组件 `apps/lobby/components/SignupBadge.tsx`，后台预览用的是同一个。加新样式：组件里加一种，
  再加进 `SIGNUP_BADGE_STYLES`、`settings.ts` 的 `SIGNUP_BADGE_LOOKS` 和后台的 `LOOKS`。
- 埋点 `badge_show`、`badge_tap`，后台「投放数据」有这两列。

## 自动弹窗

用户 12-29 定：会自己弹出来的窗口先全关，需要再开。后台「运营设置」最上面，每处一个开关。

| 设置 `popups` | 默认  | 说明                                                                         |
| ------------- | ----- | ---------------------------------------------------------------------------- |
| `howto`       | false | 第一次打开某款游戏自动弹玩法说明；`NO_AUTO_HOWTO` 里的投流游戏开了也不弹     |
| `guestGate`   | false | 游客过第 2 关（外部游戏：玩满 5 分钟）弹整屏注册提示；开了注册好礼按钮就不弹 |

- 弹窗广告的开关是下面的 `ads.enabled`。以后加会自己弹的窗口，也在 `popups` 里加一个默认关的开关。
- `howto` 关着时进游戏就当看过说明（记进 `k24_howto_seen`），所以再打开只对没进过那款游戏的人弹；新玩家漏斗从进游戏起算。
- 竞猜游戏的 18+ 确认不能关：说明不弹时由游戏自己那道确认（`games/_kit/src/wager.ts`）负责。
- `/v1/promo` 拿不到时按全关处理。

## 弹窗广告

| 设置 `ads`                   | 默认         | 说明                                                                      |
| ---------------------------- | ------------ | ------------------------------------------------------------------------- |
| `enabled`                    | false        | 总开关                                                                    |
| `onEnterGame` / `onGameOver` | true / false | 进游戏时弹、一局结束时弹                                                  |
| `showToRegistered`           | false        | 注册用户也弹                                                              |
| `minIntervalSec`             | 180          | 两次至少间隔                                                              |
| `maxPerDay`                  | 6            | 每台设备每天最多（0 = 不限）                                              |
| `closeAfterSec`              | 5            | 几秒后才能关                                                              |
| `source`                     | images       | `images` 自己的图片广告；`code` 第三方广告代码                            |
| `creatives`                  | []           | `{id, image(https), link(https 或空), weight 1–100, enabled}`，最多 50 条 |
| `code`                       | ''           | 第三方广告 HTML/JS，最多 20000 字                                         |

- 公开接口 `GET /v1/promo`（不用登录，缓存 60 秒）：`{bonus:{guestStart, register}, ads}`；广告关着时
  `ads = {enabled:false}`，只带启用的图片。
- 第三方代码放在 `sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"` 的 iframe 里
  （不同源），拿不到大厅的登录 token 和余额。需要同源才能跑的广告代码（例如要读写本站 cookie 的）在这里跑不起来。
- 新玩家先玩完一局才会看到弹窗：第一局开始前和刚结束时都不弹；之后进游戏时、第二局起每局结束时，按上面的设置弹。
  局数按设备记（`k24_ad_rounds`），不分游戏；外部游戏不报"一局结束"，进过一次算一局。
- 频率计数只在本机 localStorage（`k24_ad_log`）。广告显示时游戏暂停。
- 管理接口：`GET /v1/admin/settings`、`PUT /v1/admin/settings/:key`（key = bonus | ads，记 admin_audit）。

## 游戏界面挂屏广告

设置 `banner`：`enabled`（默认 true）、`showToRegistered`（默认 true）、`rotateSec`（2–120，默认 5）、
`creatives`（手机端游戏上方横幅，640×100）、`side`（电脑端竖屏游戏左侧竖幅，300×600），图片格式同弹窗广告。

- 某一组没有启用的图时，大厅在那个位置放自家游戏图（推荐其他自研游戏，不推竞猜和当前这款），点了进那款游戏。
- 手机端游戏页：不显示搜索行，游戏上方一行是「返回主页 · 横幅 · 玩法说明」，竖屏游戏高度 = 屏幕高度减去页头和这一行，进游戏不用滑动；Theater、全屏只在电脑端。
- 电脑端：竖屏游戏（宽 ≥ 1024）左侧竖幅、右侧 6 个其他游戏卡片；横屏游戏没有两侧空间，用横幅。全屏时都不显示。所有游戏页（含竞猜游戏）都显示（用户 12-21 定）。
- 12-28 起（用户定）：进游戏默认全屏（`GameStage` 的 `immersive`，页面内铺满），手机电脑、所有游戏都一样；顶部横幅先不放（`TOP_BANNER = false`，改回 `true` 就恢复）。左侧竖幅和右侧卡片要玩家退出全屏才看得到。
- 横幅和左侧竖幅右上角有 X：玩家点了这次进游戏不再显示广告，游戏自动全屏（支持全屏 API 的浏览器用真全屏；iPhone Safari 用页面内铺满，点悬浮球退出）。不重载游戏 iframe，不重复记 game_start。右侧游戏卡片不是广告，退出全屏后仍显示。
- `GET /v1/promo` 带 `banner`；关掉时 `{enabled:false}`。
