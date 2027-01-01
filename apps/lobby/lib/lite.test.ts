import { afterEach, describe, expect, it, vi } from "vitest";
import { earlyKeys } from "@khelo/sun-sdk";
import type { LiteState } from "./lite";

const TOKEN = "v1.u-42.1799999999.sig";
const ORIGIN = "https://sunqq.app";
const AUTO = `${ORIGIN}/games/jet/index.html?host=${encodeURIComponent(ORIGIN)}&lang=hl&auto=1`;
const on = { enabled: true, metaPixelId: "1234567890", ga4Id: "", googleAdsId: "", googleAdsSignupLabel: "", googleAdsRedeemLabel: "", googleAdsEngagedLabel: "", tiktokPixelId: "" } as const;

type Opts = { search?: string; frameUrl?: string; fresh?: boolean; loaded?: boolean; token?: string | null; wallet?: unknown; pixel?: boolean };

/** 假的页面：有游戏 iframe、抢跑脚本留下的东西、小包的配置 */
async function setup(o: Opts = {}) {
  vi.useFakeTimers();
  const store = new Map<string, string>();
  const localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
  const on_ = (map: Map<string, Set<(e: unknown) => void>>) => ({
    addEventListener: (t: string, f: (e: unknown) => void) => void (map.get(t) ?? map.set(t, new Set()).get(t)!).add(f),
    removeEventListener: (t: string, f: (e: unknown) => void) => void map.get(t)?.delete(f),
  });
  const winL = new Map<string, Set<(e: unknown) => void>>();
  const docL = new Map<string, Set<(e: unknown) => void>>();
  const frameL = new Map<string, Set<(e: unknown) => void>>();
  const fire = (map: Map<string, Set<(e: unknown) => void>>, t: string, e: unknown = {}) => [...(map.get(t) ?? [])].forEach((f) => f(e));

  const posted: { msg: { type: string; id: string; payload: { ok: boolean; result: Record<string, unknown> } }; origin: string }[] = [];
  const frameWin = { postMessage: (msg: never, origin: string) => void posted.push({ msg, origin }) };
  const frame = { contentWindow: frameWin, ...on_(frameL) };
  const cover = { style: {} as Record<string, string> };
  const scripts: { src?: string; id?: string; async?: boolean }[] = [];
  const document = {
    cookie: "", title: "", referrer: "", visibilityState: "visible",
    createElement: () => ({}),
    head: { appendChild: (el: { src?: string }) => { if (el.src?.startsWith("/_next/")) scripts.push(el); } },
    querySelector: (sel: string) => (sel === "[data-k24-loading]" ? cover : null),
    ...on_(docL),
  };
  const fetched: { url: string; body: Record<string, unknown> }[] = [];
  const fetch = vi.fn(async (url: string, init?: { body?: string }) => { fetched.push({ url, body: init?.body ? JSON.parse(init.body) : {} }); return { ok: true, json: async () => ({}) }; });
  const search = o.search ?? "?utm_source=facebook&utm_medium=paid&utm_campaign=mix&utm_id=777&fbclid=abc";
  const location = { search, pathname: "/game/jet", origin: ORIGIN, hostname: "sunqq.app", href: `${ORIGIN}/game/jet${search}` };
  const k = earlyKeys("jet");
  const boot = {
    token: Promise.resolve(o.token === undefined ? TOKEN : o.token), at: 1000, fresh: o.fresh ?? true,
    responses: {
      [k.wallet]: Promise.resolve(o.wallet === undefined ? { balance: 0, stars: 0, play: { fee: 5000, freeLeft: 1 } } : o.wallet),
      [k.prices]: Promise.resolve({ items: [{ gameId: "*", item: "revive", price: 5000 }] }),
      [k.itemAds]: Promise.resolve({ on: true, items: ["revive"], perRun: 2 }),
      [k.session]: Promise.resolve({ sessionId: "s-1" }),
    } as Record<string, Promise<unknown>>,
  };
  const win: Record<string, unknown> = {
    __k24liteCfg: { gameId: "jet", chunks: [["/_next/static/chunks/a.js", ""], ["/_next/static/chunks/webpack.js", "_R_"]] },
    __k24early: { frame, url: o.frameUrl ?? AUTO, q: [], loaded: o.loaded ?? false, off() {} },
    __k24boot: boot,
    __k24promo: Promise.resolve(o.pixel === false ? { tracking: { enabled: false } } : { tracking: on }),
    location, document, localStorage,
    setTimeout: (f: () => void, ms: number) => setTimeout(f, ms), clearTimeout: (t: never) => clearTimeout(t),
    ...on_(winL),
  };
  vi.stubGlobal("window", win);
  vi.stubGlobal("localStorage", localStorage);
  vi.stubGlobal("location", location);
  vi.stubGlobal("document", document);
  vi.stubGlobal("fetch", fetch);
  vi.stubGlobal("performance", { now: () => Date.now() % 100_000, getEntriesByType: () => [{ name: location.href }] });
  vi.stubEnv("NEXT_PUBLIC_SUN_API", "https://api.test");
  vi.resetModules();
  const m = await import("../lite/entry");
  m.startLite(win as never);
  const flush = () => vi.advanceTimersByTimeAsync(0);
  await flush();
  /** 游戏发来一条消息 */
  const say = (type: string, payload?: unknown, id?: string, from: unknown = frameWin, origin = ORIGIN) =>
    fire(winL, "message", { source: from, origin, data: { type: `khelo24:${type}`, v: 1, ...(id ? { id } : {}), ...(payload === undefined ? {} : { payload }) } });
  const fbq = () => ((win.fbq as { queue: unknown[][] } | undefined)?.queue ?? []).filter((e) => e[0] === "track" || e[0] === "trackCustom").map((e) => e[1]);
  const lite = () => win.__k24lite as LiteState | undefined;
  return { m, win, boot, scripts, posted, cover, fetched, say, fbq, lite, flush, loadFrame: () => fire(frameL, "load"), tap: () => fire(docL, "pointerdown"), winL, frameL, docL, store };
}

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetModules(); });

describe("liteFor: who gets the game first", () => {
  it("only first-time visitors whose game starts by itself", async () => {
    const { m } = await setup({ fresh: false });
    expect(m.liteFor(AUTO, { fresh: true })).toBe(true);
    expect(m.liteFor(AUTO, { fresh: false })).toBe(false);
    expect(m.liteFor(AUTO, {})).toBe(false);
    expect(m.liteFor(AUTO.replace("&auto=1", ""), { fresh: true })).toBe(false);
    expect(m.liteFor(`${AUTO}&room=ABC123`, { fresh: true })).toBe(false);
    expect(m.liteFor(AUTO, { fresh: true }, "?utm_id=1&k24lite=0")).toBe(false);
  });
});

describe("everyone else: the lobby loads at once, nothing else changes", () => {
  for (const [name, o] of Object.entries<Opts>({
    "returning visitor": { fresh: false },
    "no auto start (not an ad click)": { frameUrl: AUTO.replace("&auto=1", "") },
    "friend room link": { frameUrl: `${AUTO}&room=ABC123` },
    "switched off in the address": { search: "?utm_id=1&k24lite=0" },
  }))
    it(name, async () => {
      const t = await setup(o);
      expect(t.scripts.map((s) => [s.src, s.id ?? "", s.async])).toEqual([["/_next/static/chunks/a.js", "", true], ["/_next/static/chunks/webpack.js", "_R_", true]]);
      expect(t.win.__k24t).toBeUndefined();
      expect(t.lite()).toBeUndefined();
      expect(t.fetched).toEqual([]);
      expect(t.winL.get("message")?.size ?? 0).toBe(0);
      t.say("init", { gameId: "jet", sdkVersion: "1" }, "i1");
      await t.flush();
      expect(t.posted).toEqual([]);
    });

  it("does nothing on a page that was not rewritten", async () => {
    const t = await setup();
    const before = t.scripts.length;
    delete t.win.__k24liteCfg;
    t.m.startLite(t.win as never);
    expect(t.scripts.length).toBe(before);
  });
});

describe("first-time ad visitor: game first", () => {
  it("holds the lobby scripts, records the visit and first open right away", async () => {
    const t = await setup();
    expect(t.scripts).toEqual([]);
    expect(t.lite()?.game).toBe("jet");
    const visit = t.fetched.find((f) => f.url.endsWith("/v1/visit"))!;
    expect(visit.body).toMatchObject({ game: "jet", landing: true, adId: "777", source: "facebook", campaign: "mix" });
    expect(t.store.get("k24_first_open")).toBeTruthy();
    await vi.advanceTimersByTimeAsync(2100);
    const track = t.fetched.find((f) => f.url.endsWith("/v1/track"))!;
    expect((track.body.events as { name: string }[]).map((e) => e.name)).toEqual(["first_open"]);
    expect(track.body.attribution).toMatchObject({ source: "facebook", medium: "paid", campaign: "mix", clickType: "fbclid" });
    expect(t.scripts).toEqual([]);
  });

  it("answers the game's init from the early requests", async () => {
    const t = await setup();
    t.say("init", { gameId: "jet", sdkVersion: "1.0.0" }, "init-1");
    await t.flush();
    expect(t.posted).toHaveLength(1);
    expect(t.posted[0]!.origin).toBe(ORIGIN);
    expect(t.posted[0]!.msg).toEqual({
      type: "khelo24:response", v: 1, id: "init-1",
      payload: { ok: true, result: { userId: "u-42", balance: 0, prices: [{ gameId: "*", item: "revive", price: 5000 }], sessionId: "s-1", play: { fee: 5000, freeLeft: 1 }, ads: { items: ["revive"], perRun: 2 } } },
    });
    expect(t.scripts).toEqual([]);
  });

  it("ignores messages from other windows or origins", async () => {
    const t = await setup();
    t.say("init", { gameId: "jet" }, "x1", {});
    t.say("init", { gameId: "jet" }, "x2", undefined, "https://evil.example");
    t.say("step", { step: "ready" }, undefined, {});
    await t.flush();
    expect(t.posted).toEqual([]);
    expect(t.scripts).toEqual([]);
  });

  it("when the game frame has loaded: hides the cover, sends ViewContent once", async () => {
    const t = await setup();
    t.loadFrame();
    await t.flush();
    expect(t.cover.style.display).toBe("none");
    expect(t.fbq()).toEqual(["PageView", "ViewContent"]);
    expect(t.lite()?.sent.load).toBe(true);
    expect(t.store.get("k24_games_started")).toBe("1");
    await vi.advanceTimersByTimeAsync(2100);
    const names = t.fetched.filter((f) => f.url.endsWith("/v1/track")).flatMap((f) => (f.body.events as { name: string; game?: string }[]).map((e) => `${e.name}:${e.game ?? ""}`));
    expect(names).toEqual(["first_open:", "game_start:jet"]);
    const last = t.fetched.filter((f) => f.url.endsWith("/v1/visit")).pop()!;
    expect(typeof last.body.loadMs).toBe("number");
  });

  it("a frame that loaded before this script ran counts too", async () => {
    const t = await setup({ loaded: true });
    expect(t.cover.style.display).toBe("none");
    expect(t.fbq()).toEqual(["PageView", "ViewContent"]);
  });

  it("does not send the landing PageView again when the lobby reports the same page", async () => {
    const t = await setup();
    // 大厅跑起来后 Tracking 组件会再报一次落地页
    (t.win.__k24t as { trackPage(p: string): void }).trackPage("/game/jet");
    expect(t.fbq()).toEqual(["PageView"]);
    (t.win.__k24t as { trackPage(p: string): void }).trackPage("/game/kancha");
    expect(t.fbq()).toEqual(["PageView", "PageView"]);
    (t.win.__k24t as { trackPage(p: string): void }).trackPage("/game/jet");
    expect(t.fbq()).toEqual(["PageView", "PageView", "PageView"]);
  });

  it("starts the lobby when the game says it is ready, and keeps the early data fresh for it", async () => {
    const t = await setup();
    t.say("init", { gameId: "jet", sdkVersion: "1.0.0" }, "init-1");
    await t.flush();
    vi.setSystemTime(Date.now() + 9000);
    t.say("step", { step: "ready" });
    expect(t.scripts.map((s) => s.src)).toEqual(["/_next/static/chunks/a.js", "/_next/static/chunks/webpack.js"]);
    expect(t.scripts[1]!.id).toBe("_R_");
    expect(t.boot.at).toBe(Date.now());
    t.say("step", { step: "ready" });
    expect(t.scripts).toHaveLength(2);
    const last = t.fetched.filter((f) => f.url.endsWith("/v1/visit")).length;
    await vi.advanceTimersByTimeAsync(600);
    const v = t.fetched.filter((f) => f.url.endsWith("/v1/visit"));
    expect(v.length).toBeGreaterThan(last);
    expect(typeof v.pop()!.body.readyMs).toBe("number");
  });

  it("sends PlayedGame itself if the player is already playing before the lobby is up, once", async () => {
    const t = await setup();
    t.loadFrame();
    t.say("step", { step: "ready" });
    t.say("play", { op: "start", clientPlayId: "p1" }, "p-1");
    t.say("step", { step: "real" });
    t.say("step", { step: "real" });
    await t.flush();
    expect(t.fbq()).toEqual(["PageView", "ViewContent", "PlayedGame"]);
    expect(t.lite()?.sent.real).toBe(true);
    await vi.advanceTimersByTimeAsync(600);
    expect(typeof t.fetched.filter((f) => f.url.endsWith("/v1/visit")).pop()!.body.playMs).toBe("number");
    // 开局请求不在这里回答：等大厅来收
    expect(t.posted).toEqual([]);
  });

  it("stops listening once the lobby takes over", async () => {
    const t = await setup();
    const { takeLite } = await import("./lite");
    const st = takeLite("jet")!;
    expect(st.game).toBe("jet");
    expect(t.lite()).toBeUndefined();
    expect(takeLite("jet")).toBeNull();
    t.say("init", { gameId: "jet" }, "late");
    t.say("step", { step: "real" });
    t.loadFrame();
    await t.flush();
    expect(t.posted).toEqual([]);
    expect(st.sent).toEqual({ load: false, real: false });
    expect(t.fbq()).toEqual(["PageView"]);
    // 12 秒的保险也不再触发
    await vi.advanceTimersByTimeAsync(13_000);
    expect(t.scripts).toEqual([]);
  });

  it("does not answer an init that arrives just before the lobby takes over", async () => {
    const t = await setup();
    const { takeLite } = await import("./lite");
    t.say("init", { gameId: "jet", sdkVersion: "1.0.0" }, "init-1");
    takeLite("jet");
    await t.flush();
    expect(t.posted).toEqual([]);
  });
});

describe("first-time ad visitor: when something is off, hand over to the lobby", () => {
  it("guest login failed", async () => {
    const t = await setup({ token: null });
    expect(t.scripts).toHaveLength(2);
    t.say("init", { gameId: "jet" }, "i1");
    await t.flush();
    expect(t.posted).toEqual([]);
  });
  it("no balance to answer init with", async () => {
    const t = await setup({ wallet: null });
    expect(t.scripts).toEqual([]);
    t.say("init", { gameId: "jet" }, "i1");
    await t.flush();
    expect(t.posted).toEqual([]);
    expect(t.scripts).toHaveLength(2);
  });
  it("init for another game", async () => {
    const t = await setup();
    t.say("init", { gameId: "kancha" }, "i1");
    expect(t.scripts).toHaveLength(2);
  });
  it("the game is still not ready after 12 seconds", async () => {
    const t = await setup();
    await vi.advanceTimersByTimeAsync(11_900);
    expect(t.scripts).toEqual([]);
    await vi.advanceTimersByTimeAsync(200);
    expect(t.scripts).toHaveLength(2);
  });
  it("the player taps the page outside the game", async () => {
    const t = await setup();
    t.tap();
    expect(t.scripts).toHaveLength(2);
    t.tap();
    expect(t.scripts).toHaveLength(2);
  });
  it("the pixel is off: nothing is sent to Meta, our own records still are", async () => {
    const t = await setup({ pixel: false });
    t.loadFrame();
    await t.flush();
    expect(t.win.fbq).toBeUndefined();
    expect(t.fetched.some((f) => f.url.endsWith("/v1/visit"))).toBe(true);
  });
});
