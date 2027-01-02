// 每次打开游戏页记一行：多久加载好、多久能玩、多久点开始、停留多久（只进自己的报表，不发广告像素）。
// 玩家随时会走，走的时候又不一定发得出请求，所以进来就先报一次，之后每走到一步再报目前为止的全部数字，
// 服务端按 id 合并（services/sun-api/src/visits.ts）。
import { SUN_API, currentToken } from "@/lib/sun-env";
import { captureAttribution, storedAttribution } from "@/lib/track";

/** 停留到这些秒数各报一次：有的手机 App 直接杀掉页面，收不到离开事件，靠它们知道至少待了多久 */
const CHECKPOINTS = [10, 30, 60];
const SEND_DELAY = 500;

export type VisitStep = "load" | "ready" | "play";
export interface Visit {
  /** 走到了哪一步；同一步只记第一次 */
  mark(step: VisitStep): void;
  /** 离开游戏页（站内跳走） */
  end(): void;
}

/** 前台时间：只累计页面可见的时候。start 是计时起点，now 用同一个时钟。 */
export function visibleTimer(start: number, visible: boolean) {
  let since = visible ? start : null;
  let total = 0;
  return {
    set(on: boolean, now: number) {
      if (on && since === null) since = now;
      else if (!on && since !== null) { total += now - since; since = null; }
    },
    read: (now: number) => total + (since === null ? 0 : now - since),
  };
}

const newId = () => {
  try { return crypto.randomUUID(); } catch { return `v-${Date.now().toString(36)}-${Math.random().toString(36).slice(2).padEnd(12, "0")}`; }
};

let landingUsed = false;
/** 落地那次打开已经由"先加载游戏"脚本记了（lib/lite.ts）：之后在站内再进游戏页都不算落地 */
export function markLandingUsed() { landingUsed = true; }
/** 这次打开网页直接进的就是这个游戏页（不是从站内跳过来的），时间可以从打开网页算起 */
function isLanding(): boolean {
  if (landingUsed) return false;
  landingUsed = true;
  try {
    const nav = performance.getEntriesByType("navigation")[0];
    return !!nav && new URL(nav.name).pathname === location.pathname;
  } catch { return false; }
}

export function startVisit(game: string): Visit {
  if (!SUN_API) return { mark: () => {}, end: () => {} };
  const id = newId();
  const landing = isLanding();
  const t0 = landing ? 0 : performance.now(); // performance.now() 的零点就是开始打开网页的时刻
  const attr = landing ? captureAttribution() : storedAttribution(); // 第一次打开时，来源可能还没被 startTracking 记下
  const adId = landing ? new URLSearchParams(location.search).get("utm_id") ?? "" : "";
  const visible = () => document.visibilityState !== "hidden";
  const timer = visibleTimer(t0, visible());
  const steps: Partial<Record<VisitStep, number>> = {};
  let pending: number | undefined;
  let ended = false;

  const send = () => {
    window.clearTimeout(pending);
    pending = undefined;
    const token = currentToken();
    void fetch(`${SUN_API}/v1/visit`, {
      method: "POST",
      keepalive: true,
      headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({
        id, game, landing, adId,
        source: attr?.source ?? "direct", campaign: attr?.campaign ?? "",
        loadMs: steps.load, readyMs: steps.ready, playMs: steps.play,
        stayMs: Math.round(timer.read(performance.now())),
      }),
    }).catch(() => undefined);
  };
  const soon = () => { pending ??= window.setTimeout(send, SEND_DELAY); };

  const onVisibility = () => {
    timer.set(visible(), performance.now());
    if (!visible()) send();
  };
  const onPageHide = () => { timer.set(false, performance.now()); send(); };
  const onPageShow = () => timer.set(visible(), performance.now()); // 从浏览器的后退缓存里回来
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("pagehide", onPageHide);
  window.addEventListener("pageshow", onPageShow);
  const checks = CHECKPOINTS.map((s) => window.setTimeout(() => { if (visible()) send(); }, s * 1000));
  send(); // 先占一行：没等到加载好就走的人也要算

  return {
    mark(step) {
      if (ended || steps[step] !== undefined) return;
      steps[step] = Math.round(performance.now() - t0);
      soon();
    },
    end() {
      if (ended) return;
      ended = true;
      checks.forEach((c) => window.clearTimeout(c));
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("pageshow", onPageShow);
      timer.set(false, performance.now());
      send();
    },
  };
}
