// 广告访客"先加载游戏"：这段脚本被单独打成一个小包，直接写进游戏页的 HTML（scripts/lite-pages.mjs，
// 构建完大厅后执行；说明见 docs/integration/lite-landing.md）。
//
// 背景：点广告进来的人多半是慢网络，页面上同时在下两样东西——游戏（引擎 + 美术）和大厅自己的脚本
//（约 230KB）。带宽就那么多，大厅脚本每占 100KB，游戏就晚半秒能玩；而游戏开局只需要大厅回答一句 init
//（账号、余额、价格），这些数据页面一打开就已经抢跑去拿了（lib/early-boot.ts）。
//
// 所以对第一次来的广告访客（游戏直接开打的那种，见 liteFor）：
//   1. 大厅脚本先不下（构建时已从 HTML 里拿掉，记在 __k24liteCfg.chunks）；
//   2. 游戏的 init 由这里用抢跑拿到的数据回答；
//   3. 埋点和像素用的是大厅同一份代码（lib/track.ts、lib/visit.ts），只是提前在这里跑：
//      记归因、首次打开、这次打开的记录、游戏加载好时的 ViewContent，时机都不晚于以前；
//   4. 游戏报"能玩了"（或者等了 12 秒、玩家点了页面上别的地方、哪一步出了岔子）就开始下大厅脚本，
//      大厅跑起来后接手（SunGameFrame 补收游戏发过的消息，GameStage 用 lib/lite.ts 接手埋点）。
// 其他访客：一进来就下大厅脚本，其余什么都不做，和以前一样。
import { earlyInitResult, earlyKeys, type EarlyRequests } from '@khelo/sun-sdk';
import type { EarlyFrame } from '@/lib/game-frame';
import { LITE_KEY, type LiteState } from '@/lib/lite';
import { SHARED_TRACK, localTrack, type TrackApi, type TrackingConfig } from '@/lib/track';
import { startVisit } from '@/lib/visit';

export type LiteConfig = {
  /** 阳光 SDK 的 gameId（游戏 init 里报的那个） */
  gameId: string;
  /** 从 HTML 里拿掉的大厅脚本：[地址, id] */
  chunks: [string, string][];
};
type W = Window & {
  __k24liteCfg?: LiteConfig;
  __k24early?: EarlyFrame;
  __k24boot?: EarlyRequests;
  __k24promo?: Promise<{ tracking?: TrackingConfig } | null>;
  [SHARED_TRACK]?: TrackApi;
  [LITE_KEY]?: LiteState;
};

/** 等这么久游戏还没报"能玩了"，就不等了，开始下大厅脚本 */
export const LITE_TIMEOUT_MS = 12_000;

/**
 * 哪些访客先加载游戏：第一次来的广告访客，而且游戏会直接开打（地址上有 auto=1，见 lib/game-frame.ts 的 AUTO_START）。
 * 这些人开头几秒只看示范、不需要大厅。老访客（本机已有账号）可能进菜单点「开始」，那一下要大厅马上收开局费，
 * 所以他们照旧先加载大厅；好友房间链接也照旧。
 */
export function liteFor(
  frameUrl: string,
  boot: Pick<EarlyRequests, 'fresh'>,
  pageSearch = '',
): boolean {
  // 网址上加 k24lite=0 可以临时关掉（对比测速、排查问题用）
  if (new URLSearchParams(pageSearch).get('k24lite') === '0') return false;
  const q = new URL(frameUrl).searchParams;
  return boot.fresh === true && q.get('auto') === '1' && !q.get('room');
}

export function startLite(w: W = window as W): void {
  const cfg = w.__k24liteCfg;
  if (!cfg) return;
  const doc = w.document;
  let gone = false;
  let answered = false;
  /** 开始下大厅脚本（只做一次） */
  const go = () => {
    if (gone) return;
    gone = true;
    // 游戏已经用上了这批抢跑数据：大厅的钱包接着用同一批（同一个 sessionId），别因为"过了 20 秒"再要一遍
    if (answered && w.__k24boot) w.__k24boot.at = Date.now();
    for (const [src, id] of cfg.chunks) {
      const s = doc.createElement('script');
      s.async = true;
      if (id) s.id = id;
      s.src = src;
      doc.head.appendChild(s);
    }
  };
  try {
    const frame = w.__k24early;
    const boot = w.__k24boot;
    if (!frame || !boot || !liteFor(frame.url, boot, w.location.search)) return go();

    // —— 埋点、像素：和大厅 components/Tracking.tsx 做的一样，只是提前 ——
    const path = w.location.pathname;
    let firstPage = true;
    w[SHARED_TRACK] = {
      ...localTrack,
      startTracking() {}, // 下面已经做了
      trackPage(p) {
        // 大厅跑起来后会再报一次落地页：已经报过，跳过这一次
        const skip = firstPage && p === path;
        firstPage = false;
        if (!skip) localTrack.trackPage(p);
      },
    };
    localTrack.startTracking();
    localTrack.trackPage(path);
    // 后台配置没拿到（null）就留给大厅：它会自己再拿一次
    void w.__k24promo?.then((p) => {
      if (p) localTrack.initPixels(p.tracking);
    });

    const game = path.split('/').filter(Boolean).pop() ?? cfg.gameId;
    const visit = startVisit(game);
    const sent = { load: false, real: false };
    const origin = new URL(frame.url).origin;

    const onLoad = () => {
      // 加载遮罩是大厅画的（GameStage），大厅还没跑起来：先把它藏掉，大厅接手后自己会拿走
      const cover = doc.querySelector<HTMLElement>('[data-k24-loading]');
      if (cover) cover.style.display = 'none';
      visit.mark('load');
      sent.load = true;
      localTrack.track('game_start', { game });
    };
    const answerInit = (id: string) => {
      const k = earlyKeys(cfg.gameId);
      const r = boot.responses;
      void Promise.all([boot.token, r[k.wallet], r[k.prices], r[k.itemAds], r[k.session]])
        .then(
          ([token, wallet, prices, itemAds, session]) =>
            earlyInitResult(token, wallet, prices, itemAds, session),
          () => null,
        )
        .then((result) => {
          if (stopped) return; // 大厅已经接手：它会回答补收到的这条 init
          if (!result) return go(); // 登录 / 余额 / 价格没拿到：交给大厅（它会重试）
          answered = true;
          frame.frame.contentWindow?.postMessage(
            { type: 'khelo24:response', v: 1, id, payload: { ok: true, result } },
            origin,
          );
        });
    };
    const onMessage = (e: MessageEvent) => {
      if (e.source !== frame.frame.contentWindow || e.origin !== origin) return;
      const d = e.data as {
        type?: unknown;
        v?: unknown;
        id?: unknown;
        payload?: { gameId?: unknown; step?: unknown; op?: unknown };
      } | null;
      if (!d || typeof d.type !== 'string' || d.v !== 1) return;
      if (d.type === 'khelo24:init') {
        if (typeof d.id === 'string' && d.payload?.gameId === cfg.gameId) answerInit(d.id);
        else go();
      } else if (d.type === 'khelo24:play') {
        // 玩家动手了（开局请求要等大厅来收，这里先把时间记下）
        if (d.payload?.op === 'start') visit.mark('play');
      } else if (d.type === 'khelo24:step') {
        if (d.payload?.step === 'ready') {
          visit.mark('ready');
          go();
        } else if (d.payload?.step === 'real' && !sent.real) {
          sent.real = true;
          localTrack.track('real_play', { game });
        }
      }
    };
    let stopped = false;
    const timer = w.setTimeout(go, LITE_TIMEOUT_MS);
    const stop = () => {
      if (stopped) return;
      stopped = true;
      w.clearTimeout(timer);
      w.removeEventListener('message', onMessage);
      frame.frame.removeEventListener('load', onLoad);
      doc.removeEventListener('pointerdown', go, true);
      doc.removeEventListener('keydown', go, true);
    };
    w[LITE_KEY] = { game, visit, sent, stop };
    // 游客登录没成（后台连不上）：游戏的 init 这里答不了，别等它来问，现在就让大厅来处理
    void boot.token.then(
      (t) => {
        if (!t && !stopped) go();
      },
      () => {
        if (!stopped) go();
      },
    );
    w.addEventListener('message', onMessage);
    if (frame.loaded) onLoad();
    else frame.frame.addEventListener('load', onLoad, { once: true });
    // 玩家点了页面上游戏以外的地方（页头、按钮）：大厅得马上来，不能让按钮没反应
    doc.addEventListener('pointerdown', go, true);
    doc.addEventListener('keydown', go, true);
  } catch {
    go();
  }
}
