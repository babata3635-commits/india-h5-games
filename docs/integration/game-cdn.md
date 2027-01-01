# 游戏文件走 CDN（换线路）

sunqq.app 在 Cloudflare 免费套餐上，印度玩家大多被分到欧洲或新加坡的机房，第一次打开游戏要多等几秒。
这个开关把游戏的程序、图片、声音改从另一家在印度有机房的 CDN 下载。

## 不变的

- 游戏的 `index.html` 仍在 `sunqq.app/games/<slug>/` 下，所以存档、和大厅的通信都不变。
- 落地页网址、Meta 像素和事件、后台都不变。
- 没设变量时，构建产物和以前一样（只多了一条跨域响应头）。

## 怎么开

1. 在 CDN 服务商建一个加速域名，源站填 `khelo24-733.pages.dev`（HTTPS，回源 Host 也用它），缓存时间跟随源站。不用配置跨域，源站已经带了 `Access-Control-Allow-Origin: *`。
2. 打开 `https://<CDN 域名>/games/jet/index.html`，能看到网页就说明通了。
3. Pages 项目 `khelo24` → 生产环境变量 `NEXT_PUBLIC_GAME_CDN` = `https://<CDN 域名>`（只写到域名），然后重新部署。预览环境不用设，设了也不生效。

走 CDN 的游戏名单是 `scripts/game-cdn.mjs` 的 `CDN_GAMES`，先只有 `jet`。

## 出问题时

- 自动：CDN 报错，或 10 秒内一个文件都没下完，游戏 iframe 会带 `nocdn=1` 重开一次，改走自己的线路，这次会话里不再试 CDN。入口已经从 CDN 跑起来以后，单张图片失败不会自动换线路。
- 手动：清空 `NEXT_PUBLIC_GAME_CDN` 后重新部署。

## 怎么看效果

后台「投放数据」→ 打开速度和停留，比较开之前和之后打飞机的「能玩」时间，按同样的时段、同样的广告比。
