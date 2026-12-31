# 商家广告统计（给在 SunQQ 投广告的商家报数）

代码：sun-api `src/promo-stats.ts`、`src/promo-report.ts`；大厅 `lib/promo-stats.ts`；后台「商家广告」页 `pages/PromoStats.tsx`。迁移 `0035_promo_stats.sql`。

## 怎么用

1. 后台「运营设置」弹窗广告、「游戏界面挂屏广告」、「任务大厅」视频、「注册好礼按钮」（填了跳转链接时），每条广告的「商家」一列填商家名（空 = 自家广告）。
2. 后台「商家广告」页按商家/按广告看展示、看到人数、点击、点击人数、点击率、视频看完，可导出 CSV。
3. 每个商家一条「报数链接」（`GET /v1/report?a=商家名&k=签名`），复制发给商家，商家打开就能看最近 7/30/90 天，不用登录。签名用 TOKEN_SECRET 算，换 TOKEN_SECRET 后旧链接失效。

## 口径

- 展示：弹窗弹出、横幅/竖幅轮到这张且这个位置真的显示着，大厅报 `POST /v1/promo/seen`（同一次进游戏页同一张只报一次）。视频由服务端在开始播放时记（任务大厅和看广告换道具都算）。
- 防虚增：只认后台现在开着的广告；同一人同一条一天最多 20 次展示、5 次点击；人数按天去重；接口按 IP 限频；爬虫/预取的点击只跳不记。
- 点击：广告链接指向 `GET /v1/go?p=位置&c=广告id&v=本机统计ID`，记点击和点击 ID 后 302 到商家链接，自动加 `utm_source=sunqq`、`utm_medium=位置`、`utm_campaign=广告id`、`sqclid=点击ID`（商家自己写了同名参数不覆盖；链接里的 `{click_id}` 换成点击 ID）。
- 视频的点击：播放时点画面任何地方或右下角按钮就在新窗口打开（任务大厅和换道具都一样，`components/VideoAdLink.tsx`），视频暂停，回来接着放；任务大厅看完后的结算弹窗里也有按钮。
- 看完：视频看够秒数领到奖励时记。
- 过关面板按钮（位置 `badge`）填了跳转链接就是一条商家广告，编号 `btn-xxxx` 由商家名和链接算出（`badgeAdId`），换商家或链接就是新的一条。
- 商家的注册数由商家用自己网站上的统计（他们自己的 Meta 像素 / GA）按 utm_source=sunqq 看。我们不把自己的 Meta 像素给商家，也不在 SunQQ 页面上运行商家的脚本；商家要在自己的像素里看展示和点击，用下面的「商家像素」。
- 以后要按注册收费时：`promo_clicks` 已存每次点击的 ID，加一个商家回传接口按 sqclid 写 `converted_at` 即可。

路径不带 ad 字样，避免被广告拦截插件挡。本机统计 ID 存 localStorage `k24_pv`，随机生成，不是登录凭据。

## 商家像素

用户 12-29 定：商家给我们像素，填到对应的那条广告上，这条广告的展示、点击发到商家自己的像素。代码 `apps/lobby/lib/partner-pixel.ts`，后台 `pages/PixelFields.tsx`，设置在每条广告的 `pixel` 里（没有迁移）。

| 字段                     | 说明                                                                                         |
| ------------------------ | -------------------------------------------------------------------------------------------- |
| `meta`                   | Meta 像素 ID。发 `https://www.facebook.com/tr?id=…&ev=…&noscript=1`（Meta 文档里的图片写法） |
| `viewEvent` `clickEvent` | 事件名，空 = `SunQQAdView` / `SunQQAdClick`                                                  |
| `params`                 | `key=value&key2=value2`，放进 Meta 的 `cd[…]`；`ad_id`、`placement` 总是自动带上             |
| `viewUrl` `clickUrl`     | 商家给的展示 / 点击追踪网址，任何平台都行                                                    |

- 只用图片请求，不加载商家的 JS，也不经过 `fbq`，所以不会混进我们自己的像素。
- 参数和网址里的 `{ad_id}`、`{placement}`、`{timestamp}` 会换成真值。
- 不带玩家账号信息；`dl` 只写网站首页，不写正在玩哪款游戏。隐私政策第 5 条有说明。
- 展示和「商家广告」报数同一个时机（同一次进游戏页同一张只发一次；视频在真正开始播放时发）。广告拦截插件会挡掉一部分，所以商家看到的数通常比我们的少。
- TikTok、GA4 没有只靠 ID 的图片写法（要在页面跑它们的 JS，或服务端带密钥发），所以后台只收追踪网址。以后要做就走服务端：TikTok Events API（商家给 access token）、GA4 Measurement Protocol（商家给 API secret）。
