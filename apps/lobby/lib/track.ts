"use client";
// 广告像素、归因、埋点（服务端见 services/sun-api/src/tracking.ts，说明见 docs/integration/ad-tracking.md）。
//
// - 归因：落地时记下 utm_* / fbclid / gclid / ttclid / 来源网站，存 90 天，随埋点发给 sun-api，
//   sun-api 把首次来源记到这个账号上（游客也有账号，注册是升级，所以注册后来源不丢）。
// - 像素：后台「投放数据」里填了哪家的 ID 就加载哪家（Meta / GA4 + Google Ads / TikTok），没填不加载。
// - 埋点：track(name) 同时发给像素和 sun-api。注册、兑换 Key 服务端自己也会记并回传广告平台，
//   像素和服务端用同一个 event_id，平台会去重。
// - 竞猜游戏页面不发任何像素事件（广告平台对博彩类很敏感，避免账户被判成博彩站）。
import { SUN_API, currentToken } from "@/lib/sun-env";

export type TrackingConfig =
  | { enabled: false }
  | {
      enabled: true;
      metaPixelId: string;
      ga4Id: string;
      googleAdsId: string;
      googleAdsSignupLabel: string;
      googleAdsRedeemLabel: string;
      googleAdsEngagedLabel: string;
      tiktokPixelId: string;
    };

export type Attribution = {
  source: string;
  medium: string;
  campaign: string;
  content: string;
  term: string;
  clickType: "" | "fbclid" | "gclid" | "gbraid" | "wbraid" | "ttclid";
  clickId: string;
  referrer: string;
  landing: string;
  firstSeen: number;
};

const ATTR_KEY = "k24_attr";
const FIRST_OPEN_KEY = "k24_first_open";
const PLAYS_KEY = "k24_games_started";
const ATTR_TTL = 90 * 86_400_000;

const ls = {
  get(k: string) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k: string, v: string) { try { localStorage.setItem(k, v); } catch { /* 无痕模式 */ } },
};

const CLICK_PARAMS = ["fbclid", "gclid", "gbraid", "wbraid", "ttclid"] as const;
const CLICK_SOURCE: Record<(typeof CLICK_PARAMS)[number], string> = { fbclid: "facebook", gclid: "google", gbraid: "google", wbraid: "google", ttclid: "tiktok" };
const SEARCH = /(^|\.)(google|bing|yahoo|duckduckgo|yandex|baidu)\./;
const SOCIAL: [RegExp, string][] = [
  [/(^|\.)(facebook|fb|instagram|messenger)\.(com|me)$|^l\.facebook\.com$|^lm\.facebook\.com$/, "facebook"],
  [/(^|\.)tiktok\.com$/, "tiktok"],
  [/(^|\.)(youtube\.com|youtu\.be)$/, "youtube"],
  [/(^|\.)(t\.co|twitter\.com|x\.com)$/, "twitter"],
  [/(^|\.)(whatsapp\.com|wa\.me)$/, "whatsapp"],
  [/(^|\.)(t\.me|telegram\.org)$/, "telegram"],
];

const cut = (s: string | null | undefined, n: number) => (s ?? "").trim().slice(0, n);

/** 从落地网址和来源网站算出归因。没有任何来源信息时返回 null（直接打开）。纯函数，测试用。 */
export function parseLanding(href: string, referrer: string, now: number, ownHost: string): Attribution | null {
  let url: URL;
  try { url = new URL(href); } catch { return null; }
  const q = url.searchParams;
  const a: Attribution = {
    source: cut(q.get("utm_source"), 60).toLowerCase(),
    medium: cut(q.get("utm_medium"), 60).toLowerCase(),
    campaign: cut(q.get("utm_campaign"), 120),
    content: cut(q.get("utm_content"), 120),
    term: cut(q.get("utm_term"), 120),
    clickType: "",
    clickId: "",
    referrer: "",
    landing: cut(url.origin + url.pathname + url.search, 300),
    firstSeen: now,
  };
  for (const p of CLICK_PARAMS) {
    const v = q.get(p);
    if (v) { a.clickType = p; a.clickId = cut(v, 500); break; }
  }
  let refHost = "";
  try { refHost = referrer ? new URL(referrer).hostname.toLowerCase() : ""; } catch { /* ignore */ }
  if (refHost === ownHost || refHost.endsWith(`.${ownHost}`)) refHost = "";
  a.referrer = refHost;
  if (!a.source && a.clickType) a.source = CLICK_SOURCE[a.clickType];
  if (a.clickType && !a.medium) a.medium = "paid";
  if (!a.source && refHost) {
    if (SEARCH.test(refHost)) { a.source = refHost.match(SEARCH)![2]!; a.medium = "organic"; }
    else {
      const social = SOCIAL.find(([re]) => re.test(refHost));
      a.source = social ? social[1] : "referral";
      a.medium = social ? "social" : refHost.slice(0, 60);
    }
  }
  return a.source ? a : null;
}

/** 当前保存的归因（90 天内）。 */
export function storedAttribution(): Attribution | null {
  try {
    const a = JSON.parse(ls.get(ATTR_KEY) ?? "null") as Attribution | null;
    return a && Date.now() - a.firstSeen < ATTR_TTL ? a : null;
  } catch { return null; }
}

/** 打开页面时调一次：这次是从广告/链接进来的，就记下（覆盖旧的，算最近一次点击）。 */
export function captureAttribution(): Attribution | null {
  const a = parseLanding(location.href, document.referrer, Date.now(), location.hostname);
  if (a) { ls.set(ATTR_KEY, JSON.stringify(a)); return a; }
  return storedAttribution();
}

function cookie(name: string): string {
  const m = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return m ? decodeURIComponent(m[1]!) : "";
}

/** 发给服务端的归因：落地参数 + 各家像素的浏览器 ID。 */
function attributionPayload() {
  const a = storedAttribution();
  const ga = cookie("_ga").match(/^GA\d\.\d\.(\d+\.\d+)$/);
  let fbc = cookie("_fbc");
  if (!fbc && a?.clickType === "fbclid") fbc = `fb.1.${a.firstSeen}.${a.clickId}`;
  return { ...(a ?? { source: "direct" }), fbp: cookie("_fbp"), fbc, gaCid: ga ? ga[1] : "", ttp: cookie("_ttp") };
}

// ---------------- 像素 ----------------

type Fbq = ((...args: unknown[]) => void) & { callMethod?: unknown; queue: unknown[]; push: unknown; loaded: boolean; version: string };
type W = Window & { /** 抢跑脚本（lib/early-promo.ts）已经发过 PageView 的路径 */ __k24pv?: string; fbq?: Fbq; _fbq?: Fbq; dataLayer?: unknown[]; gtag?: (...args: unknown[]) => void; ttq?: { track: (...a: unknown[]) => void; page: () => void; identify: (o: unknown) => void; load: (id: string) => void } };
const w = () => window as unknown as W;

let cfg: TrackingConfig = { enabled: false };
let started = false;

function addScript(src: string) {
  const s = document.createElement("script");
  s.async = true;
  s.src = src;
  document.head.appendChild(s);
}

function loadMeta(id: string) {
  const win = w();
  if (win.fbq) return;
  // 官方 fbq 基础代码的等价写法：先放一个排队的 fbq，脚本加载后接管
  const n = function (...args: unknown[]) {
    if (n.callMethod) (n.callMethod as (...a: unknown[]) => void).apply(n, args);
    else n.queue.push(args);
  } as Fbq;
  n.push = n;
  n.loaded = true;
  n.version = "2.0";
  n.queue = [];
  win.fbq = n;
  win._fbq ??= n;
  addScript("https://connect.facebook.net/en_US/fbevents.js");
  // 关掉 Meta 的"自动事件"（自动记按钮点击、页面元数据）：它们不经过 pixelEvent，
  // 会在竞猜页面上照样发出去。我们要的事件都是手动发的，不受影响。必须在 init 之前设置。
  win.fbq("set", "autoConfig", false, id);
  win.fbq("init", id);
}

function loadGoogle(ids: string[]) {
  const win = w();
  win.dataLayer = win.dataLayer || [];
  // gtag 要的是 arguments 对象，不能换成数组
  win.gtag = function gtag() { (win.dataLayer as unknown[]).push(arguments); }; // eslint-disable-line prefer-rest-params
  win.gtag("js", new Date());
  // 单页应用：页面浏览由 trackPage 手动发（竞猜页面不发）
  for (const id of ids) win.gtag("config", id, { send_page_view: false });
  addScript(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ids[0]!)}`);
}

function loadTikTok(id: string) {
  const win = w();
  if (win.ttq) return;
  // TikTok 官方基础代码（只把 ID 换成后台填的，ID 已按 [A-Z0-9] 校验）
  const s = document.createElement("script");
  s.text = `!function(w,d,t){w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];ttq.methods=["page","track","identify","instances","debug","on","off","once","ready","alias","group","enableCookie","disableCookie","holdConsent","revokeConsent","grantConsent"],ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);ttq.instance=function(t){for(var e=ttq._i[t]||[],n=0;n<ttq.methods.length;n++)ttq.setAndDefer(e,ttq.methods[n]);return e},ttq.load=function(e,n){var r="https://analytics.tiktok.com/i18n/pixel/events.js",o=n&&n.partner;ttq._i=ttq._i||{},ttq._i[e]=[],ttq._i[e]._u=r,ttq._t=ttq._t||{},ttq._t[e]=+new Date,ttq._o=ttq._o||{},ttq._o[e]=n||{};n=document.createElement("script");n.type="text/javascript",n.async=!0,n.src=r+"?sdkid="+e+"&lib="+t;e=document.getElementsByTagName("script")[0];e.parentNode.insertBefore(n,e)};ttq.load(${JSON.stringify(id)});}(window,document,'ttq');`;
  document.head.appendChild(s);
}

/** 按后台配置加载像素（只加载一次）。 */
function initPixelsLocal(c: TrackingConfig | undefined) {
  if (started || !c?.enabled) return;
  started = true;
  cfg = c;
  if (/^\d{6,20}$/.test(c.metaPixelId)) loadMeta(c.metaPixelId);
  const google = [c.ga4Id, c.googleAdsId].filter((x) => /^(G-[A-Z0-9]{4,16}|AW-\d{6,15})$/.test(x));
  if (google.length) loadGoogle(google);
  if (/^[A-Z0-9]{10,30}$/.test(c.tiktokPixelId)) loadTikTok(c.tiktokPixelId);
  if (lastPage) trackPageLocal(lastPage);
  // 配置到之前发生的事件（二次打开时游戏从缓存加载，常比配置先到）现在补发
  for (const send of early.splice(0)) send();
}

/** 告诉像素这是哪个账号（Meta/TikTok 会自己做哈希，服务端回传用同一个账号 ID 的 SHA-256 对上）。 */
function identifyLocal(userId: string | null | undefined) {
  if (!userId || !cfg.enabled) return;
  const win = w();
  if (win.fbq && cfg.metaPixelId) win.fbq("init", cfg.metaPixelId, { external_id: userId });
  win.ttq?.identify({ external_id: userId });
}

let lastPage = "";
function trackPageLocal(path: string) {
  lastPage = path;
  if (!started || !cfg.enabled) return;
  const win = w();
  // 这一页的 Meta PageView 抢跑脚本已经发过了：不重复发（只抵一次，之后换页照常发）
  if (win.__k24pv === path) win.__k24pv = undefined;
  else win.fbq?.("track", "PageView");
  win.gtag?.("event", "page_view", { page_location: location.href, page_path: path, page_title: document.title });
  win.ttq?.page();
}

// ---------------- 埋点 ----------------

export type TrackName = "first_open" | "game_start" | "real_play" | "game_over" | "howto_done" | "step_play" | "step_move1" | "step_move5" | "engaged" | "share" | "login" | "badge_show" | "badge_tap" | "sign_up" | "redeem";
type Params = { game?: string; value?: number; method?: string; id?: string };

const newId = (name: string) => `${name}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/** 像素配置还没到时先存着的事件，initPixels 时补发；像素没开就一直不发 */
const early: (() => void)[] = [];

function pixelEvent(name: TrackName, p: Params, eventId: string) {
  if (!started) {
    if (early.length < 20) early.push(() => pixelEvent(name, p, eventId));
    return;
  }
  if (!cfg.enabled) return;
  const win = w();
  const meta = (ev: string, data: Record<string, unknown> = {}, custom = false) =>
    win.fbq?.(custom ? "trackCustom" : "track", ev, data, { eventID: eventId });
  const tt = (ev: string, data: Record<string, unknown> = {}) => win.ttq?.track(ev, data, { event_id: eventId });
  const ga = (ev: string, data: Record<string, unknown> = {}) => win.gtag?.("event", ev, data);
  const ads = (label: string) => {
    if (cfg.enabled && cfg.googleAdsId && label) ga("conversion", { send_to: `${cfg.googleAdsId}/${label}`, transaction_id: eventId });
  };
  switch (name) {
    case "game_start":
      meta("ViewContent", { content_ids: [p.game], content_type: "product", content_name: p.game });
      tt("ViewContent", { contents: [{ content_id: p.game, content_name: p.game }], content_type: "product" });
      ga("game_start", { game: p.game });
      break;
    // 真的动手玩了（不是自动开局、不是误点）：给广告平台当优化目标，名字改了广告要重新选
    case "real_play":
      meta("PlayedGame", { content_ids: [p.game], content_type: "product", content_name: p.game }, true);
      ga("played_game", { game: p.game });
      break;
    case "game_over":
      ga("level_end", { level_name: p.game, success: true });
      break;
    case "engaged":
      meta("PlayedThreeGames", {}, true);
      ga("engaged_player");
      if (cfg.enabled) ads(cfg.googleAdsEngagedLabel);
      break;
    case "share":
      meta("Share", { content_name: p.game }, true);
      ga("share", { content_type: "game", item_id: p.game, method: p.method });
      break;
    case "login":
      ga("login", { method: p.method });
      break;
    case "sign_up":
      meta("CompleteRegistration", { status: true });
      tt("CompleteRegistration");
      ga("sign_up", { method: p.method });
      if (cfg.enabled) ads(cfg.googleAdsSignupLabel);
      break;
    case "redeem":
      meta("RedeemKey", { sun: p.value }, true);
      tt("SubmitForm");
      ga("earn_virtual_currency", { virtual_currency_name: "Sun", value: p.value });
      if (cfg.enabled) ads(cfg.googleAdsRedeemLabel);
      break;
  }
}

// 发给 sun-api 的队列：攒 2 秒或页面切走时一起发
type Queued = { name: TrackName; game?: string; value?: number; id: string; url: string };
let queue: Queued[] = [];
let timer: number | undefined;

// 归因补报：网络慢时，第一次上报往往早于游客登录（没 token，来源记不到账号上），
// 也早于 Meta 像素脚本写好 _fbp。每秒看一次，拿到 token 补一次，等到 _fbp 再补一次。
const LINK_TRIES = 60;
const FBP_TRIES = 30;
let linkedToken = ""; // 已经带着归因上报过的 token
let linkedFbp = false; // 上报时有没有带 _fbp
let linkTries = 0;
let linkTimer: number | undefined;

/** 还差什么没报："link" 来源还没记到账号上，"fbp" 只差 _fbp，null 都齐了。纯函数，测试用。 */
export function attributionGap(s: { token: string | null; linkedToken: string; linkedFbp: boolean }): "link" | "fbp" | null {
  if (!s.token || s.token !== s.linkedToken) return "link";
  return s.linkedFbp ? null : "fbp";
}

function linkTick() {
  linkTimer = undefined;
  const token = currentToken();
  const fbp = !!cookie("_fbp");
  let gap = attributionGap({ token, linkedToken, linkedFbp });
  if ((gap === "link" && token) || (gap === "fbp" && fbp)) {
    flush();
    gap = attributionGap({ token, linkedToken, linkedFbp });
  }
  linkTries++;
  if (gap && linkTries < (gap === "link" ? LINK_TRIES : FBP_TRIES)) watchLink();
}
function watchLink() { linkTimer ??= window.setTimeout(linkTick, 1000); }

function flush() {
  window.clearTimeout(timer);
  timer = undefined;
  if (!SUN_API) { queue = []; return; }
  const events = queue.splice(0, 20);
  const token = currentToken();
  if (token) { linkedToken = token; linkedFbp = !!cookie("_fbp"); }
  void fetch(`${SUN_API}/v1/track`, {
    method: "POST",
    keepalive: true,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ attribution: attributionPayload(), events }),
  }).catch(() => undefined);
  if (queue.length) flush();
}

/** 只发给 sun-api（例如游客账号刚建好，把归因补上） */
function syncAttributionLocal() {
  if (!SUN_API) return;
  timer ??= window.setTimeout(flush, 2000);
}

/**
 * 记一个事件：发像素，并（除注册/兑换外）发给 sun-api。注册、兑换服务端自己会记，传服务端用的 id 以便去重：
 * 注册 id = signup-<userId>，兑换 id = redeem-<redemptionId>。
 */
function trackLocal(name: TrackName, p: Params = {}) {
  if (typeof window === "undefined") return;
  const id = p.id ?? newId(name);
  pixelEvent(name, p, id);
  if (name === "sign_up" || name === "redeem") return;
  queue.push({ name, game: p.game, value: p.value, id, url: location.href.slice(0, 300) });
  // real_play 是投广告看的主要数字，马上发：等 2 秒的话，刚玩够就关页面的人会漏掉
  if (queue.length >= 20 || name === "real_play") flush();
  else timer ??= window.setTimeout(flush, 2000);
  if (name === "game_start") {
    const n = Number(ls.get(PLAYS_KEY) ?? "0") + 1;
    ls.set(PLAYS_KEY, String(n));
    if (n === 3) trackLocal("engaged");
  }
}

/** 页面加载时：记归因、首次打开 */
function startTrackingLocal() {
  captureAttribution();
  if (!ls.get(FIRST_OPEN_KEY)) {
    ls.set(FIRST_OPEN_KEY, String(Date.now()));
    trackLocal("first_open");
  } else syncAttributionLocal();
  watchLink();
  // 切走/关掉页面：没发的事件、还没记到账号上的来源，赶紧发掉
  const onHide = () => {
    if (document.visibilityState !== "hidden") return;
    const token = currentToken();
    if (queue.length || (token && token !== linkedToken)) flush();
  };
  document.addEventListener("visibilitychange", onHide);
}

// ---------------- 状态只留一份 ----------------
//
// 广告访客的"先加载游戏"脚本（lite/entry.ts）把这个文件单独打了一份小包，在大厅脚本下载之前就跑起来：
// 记归因、发像素、报 /v1/track，时机和以前一样早。大厅脚本后到，如果这里又各管各的，
// 队列、"像素配置到了没有"这些状态就成了两份（PageView 会发两次、事件会漏）。
// 所以那份先到的把自己放在 window.__k24t 上，下面这些对外的函数发现它在，就全部交给它。

const local = { initPixels: initPixelsLocal, identify: identifyLocal, trackPage: trackPageLocal, track: trackLocal, syncAttribution: syncAttributionLocal, startTracking: startTrackingLocal };
export type TrackApi = typeof local;
/** 这个模块自己的实现，不转交（lite/entry.ts 用；大厅里请用下面的 track 等） */
export const localTrack: TrackApi = local;
export const SHARED_TRACK = "__k24t";
const api = (): TrackApi => (typeof window !== "undefined" && (window as unknown as { [SHARED_TRACK]?: TrackApi })[SHARED_TRACK]) || local;

export function initPixels(c: TrackingConfig | undefined) { api().initPixels(c); }
export function identify(userId: string | null | undefined) { api().identify(userId); }
export function trackPage(path: string) { api().trackPage(path); }
/** 只发给 sun-api（例如游客账号刚建好，把归因补上） */
export function syncAttribution() { api().syncAttribution(); }
/**
 * 记一个事件：发像素，并（除注册/兑换外）发给 sun-api。注册、兑换服务端自己会记，传服务端用的 id 以便去重：
 * 注册 id = signup-<userId>，兑换 id = redeem-<redemptionId>。
 */
export function track(name: TrackName, p: Params = {}) { api().track(name, p); }
/** 页面加载时：记归因、首次打开 */
export function startTracking() { api().startTracking(); }
