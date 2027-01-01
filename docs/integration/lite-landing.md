# 广告访客"先加载游戏"

点广告进来的人多半是慢网络。页面上同时在下两样东西：游戏（引擎、美术）和大厅自己的脚本（约 230KB）。
带宽就那么多，大厅脚本每占 100KB，游戏就晚大约半秒能玩。而游戏开局只需要大厅回答一句 init（账号、余额、价格），
这些数据页面一打开就已经抢跑去拿了（`apps/lobby/lib/early-boot.ts`）。

所以对**第一次来、点广告进打飞机**的访客，顺序换成：先把游戏下完、能玩了，再下大厅脚本。

本地实测（Pixel 5 模拟、CPU 降 4 倍，新旧交替各 3 次取平均）：弱 4G 能玩 7.5 → 6.3 秒，中等 4G 4.2 → 4.0 秒（不降 CPU 是 3.3 → 2.9 秒），好 4G 3.4 → 3.1 秒。

## 对谁生效

同时满足才生效，其余访客和以前完全一样（一进来就下大厅脚本）：

- 游戏页在名单里：`scripts/lite-pages.mjs` 的 `LITE_GAMES`（现在只有 jet）；
- 直接打开游戏页（站内跳转不受影响，那条路不经过页面 HTML）；
- 游戏会直接开打：游戏地址上有 `auto=1`（广告点击，规则在 `apps/lobby/lib/game-frame.ts`），且不是好友房间链接；
- 这台设备第一次来（页面打开时本机没有登录 token，`__k24boot.fresh`）。

老访客可能进菜单点「开始」，那一下要大厅马上收开局费，所以照旧先加载大厅。

网址加 `k24lite=0` 可以临时关掉（对比测速、排查问题）；构建时设 `NEXT_PUBLIC_LITE=off` 整个不启用。

## 怎么做的

1. **构建**：大厅 `next build` 之后跑 `scripts/lite-pages.mjs`（`apps/lobby/package.json` 的 build 里）。它把
   `apps/lobby/lite/main.ts` 打成一个小包（约 13KB，压缩后约 5.5KB），写进 `/game/jet`、`/hi/game/jet` 的静态 HTML，
   并把大厅脚本的 `<script>` 标签和预加载提示从 HTML 里拿掉，地址交给小包。页面认不出来（Next 换了输出格式等）就原样不动。
2. **小包**（`apps/lobby/lite/entry.ts`）在页面里直接执行：
   - 不符合上面条件：马上把大厅脚本加回去，别的什么都不做；
   - 符合：用抢跑拿到的数据回答游戏的 init（拼法在 `packages/sun-sdk/src/early-init.ts`，和 SunHost 的结果逐字段相同，有测试对照）；
     游戏报"能玩了"就开始下大厅脚本。
3. **大厅接手**：`SunGameFrame` 照常补收游戏发过的消息（init 会被再回答一次，SDK 只认第一次）；
   `GameStage` 用 `lib/lite.ts` 的 `takeLite` 接着用同一条打开记录，已经发过的事件不再发。

出岔子就退回老办法，马上下大厅脚本：游客登录没成、余额或价格没拿到、游戏 12 秒还没报能玩、玩家点了页面上游戏以外的地方。

## 像素和埋点

小包里跑的是大厅**同一份**埋点代码（`lib/track.ts`、`lib/visit.ts`），不是另写一套：

- 记归因、首次打开、这次打开的记录（`/v1/visit`）：页面一到就做，比以前还早；
- PageView：仍由 `<head>` 里的抢跑脚本发（`lib/early-promo.ts`），没变；
- ViewContent（`game_start`）：游戏 iframe 加载好的那一刻发，定义没变；
- PlayedGame（`real_play`）：大厅还没跑起来玩家就玩够了的话，由小包发，大厅接手后不再发。

状态只留一份：小包把自己的埋点实现放在 `window.__k24t`，大厅的 `track()`、`trackPage()` 等发现它在就全部转交
（`lib/track.ts` 末尾）。所以 PageView、ViewContent、PlayedGame 都只发一次，`e2e/lite-landing.spec.ts` 逐项核对。

## 和以前不一样的地方

- 这些访客的大厅界面（页头、按钮）要等游戏能玩之后一两秒才有反应；点一下页面会立刻触发加载。
- 游客见面礼的金币动画从"加载时"变成"开打后一两秒"；开局费由大厅接手后补收（这类访客动手前是示范，不扣费）。
- 大厅脚本运行时游戏已经在跑，慢手机上可能有一次一两百毫秒的停顿。

## 改动时注意

- 小包的入口条件（`liteFor`）和 `lib/game-frame.ts` 的 `AUTO_START`、`games/_kit/src/autorule.ts` 是一套规则，改一处要看另外两处。
- 抢跑请求的键（`earlyKeys`）、`early-boot.ts` 发的请求、`HttpWallet.fromEarly` 三处要一致。
- 本地 `next start` 会把页面缓存在 `.next/server/route-cache`，重新跑 `pnpm lite-pages` 后要删掉它再重启。
- 给别的游戏用：先确认它支持 `auto=1` 直接开打，再加进 `LITE_GAMES`。
