import { afterEach, describe, expect, it, vi } from "vitest";
import { attributionGap, parseLanding } from "./track";

const NOW = 1_766_300_000_000;
const HOST = "sunqq.app";

describe("parseLanding", () => {
  it("reads utm_* and click ids", () => {
    const a = parseLanding("https://sunqq.app/game/chakka?utm_source=Facebook&utm_medium=paid_social&utm_campaign=diwali&utm_content=v3&fbclid=IwAR0", "", NOW, HOST)!;
    expect(a).toMatchObject({ source: "facebook", medium: "paid_social", campaign: "diwali", content: "v3", clickType: "fbclid", clickId: "IwAR0" });
    expect(a.landing).toBe("https://sunqq.app/game/chakka?utm_source=Facebook&utm_medium=paid_social&utm_campaign=diwali&utm_content=v3&fbclid=IwAR0");
  });
  it("infers the source from a click id when there is no utm", () => {
    expect(parseLanding("https://sunqq.app/?gclid=abc", "", NOW, HOST)).toMatchObject({ source: "google", medium: "paid", clickType: "gclid" });
    expect(parseLanding("https://sunqq.app/?ttclid=t1", "", NOW, HOST)).toMatchObject({ source: "tiktok", clickType: "ttclid" });
  });
  it("classifies referrers: search, social, other sites", () => {
    expect(parseLanding("https://sunqq.app/", "https://www.google.co.in/", NOW, HOST)).toMatchObject({ source: "google", medium: "organic" });
    expect(parseLanding("https://sunqq.app/", "https://l.facebook.com/", NOW, HOST)).toMatchObject({ source: "facebook", medium: "social" });
    expect(parseLanding("https://sunqq.app/", "https://blog.example.com/x", NOW, HOST)).toMatchObject({ source: "referral", medium: "blog.example.com" });
  });
  it("direct visits and our own pages are not a new source", () => {
    expect(parseLanding("https://sunqq.app/", "", NOW, HOST)).toBeNull();
    expect(parseLanding("https://sunqq.app/game/x", "https://sunqq.app/", NOW, HOST)).toBeNull();
  });
});

describe("attributionGap", () => {
  it("wants a re-send until the account is linked, then until _fbp was included", () => {
    expect(attributionGap({ token: null, linkedToken: "", linkedFbp: false })).toBe("link");
    expect(attributionGap({ token: "a", linkedToken: "", linkedFbp: false })).toBe("link");
    expect(attributionGap({ token: "a", linkedToken: "a", linkedFbp: false })).toBe("fbp");
    expect(attributionGap({ token: "a", linkedToken: "a", linkedFbp: true })).toBeNull();
    expect(attributionGap({ token: "b", linkedToken: "a", linkedFbp: true })).toBe("link");
  });
});

describe("pixel events before the config arrives", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

  async function setup() {
    const store = new Map<string, string>();
    const localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
    const win: Record<string, unknown> = { setTimeout: () => 1, clearTimeout: () => {}, localStorage };
    vi.stubGlobal("window", win);
    vi.stubGlobal("localStorage", localStorage);
    vi.stubGlobal("location", { pathname: "/hi/game/carrom", href: "https://sunqq.app/hi/game/carrom" });
    vi.stubGlobal("document", { cookie: "", title: "", createElement: () => ({}), head: { appendChild: () => {} } });
    vi.resetModules();
    const m = await import("./track");
    const sent = () => ((win.fbq as { queue: unknown[][] } | undefined)?.queue ?? []).filter((e) => e[0] === "track").map((e) => e[1]);
    return { m, sent };
  }
  const on = { enabled: true, metaPixelId: "1234567890", ga4Id: "", googleAdsId: "", googleAdsSignupLabel: "", googleAdsRedeemLabel: "", googleAdsEngagedLabel: "", tiktokPixelId: "" } as const;

  it("sends an early game_start once, after PageView", async () => {
    const { m, sent } = await setup();
    m.trackPage("/hi/game/carrom");
    m.track("game_start", { game: "carrom" });
    expect(sent()).toEqual([]);
    m.initPixels(on);
    expect(sent()).toEqual(["PageView", "ViewContent"]);
    m.initPixels(on);
    expect(sent()).toEqual(["PageView", "ViewContent"]);
  });

  it("turns off Meta automatic events before init (they would also fire on prediction pages)", async () => {
    const { m } = await setup();
    m.initPixels(on);
    const q = ((window as unknown as { fbq: { queue: unknown[][] } }).fbq.queue).map((e) => e.slice(0, 3));
    expect(q[0]).toEqual(["set", "autoConfig", false]);
    expect(q[1]).toEqual(["init", "1234567890"]);
  });

  it("sends nothing when tracking is off", async () => {
    const { m, sent } = await setup();
    m.track("game_start", { game: "carrom" });
    m.initPixels({ enabled: false });
    expect(sent()).toEqual([]);
  });
});

describe("one shared copy of the tracking state", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

  it("hands every call to the copy that started first (window.__k24t) when there is one", async () => {
    const calls: unknown[][] = [];
    const shared = Object.fromEntries(["initPixels", "identify", "trackPage", "track", "syncAttribution", "startTracking"].map((k) => [k, (...a: unknown[]) => void calls.push([k, ...a])]));
    const win: Record<string, unknown> = { setTimeout: () => 1, clearTimeout: () => {}, __k24t: shared };
    vi.stubGlobal("window", win);
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
    vi.stubGlobal("location", { pathname: "/game/jet", href: "https://sunqq.app/game/jet" });
    vi.stubGlobal("document", { cookie: "", title: "", referrer: "", createElement: () => ({}), head: { appendChild: () => {} }, addEventListener: () => {} });
    vi.resetModules();
    const m = await import("./track");
    const cfg = { enabled: false } as const;
    m.startTracking();
    m.initPixels(cfg);
    m.trackPage("/game/jet");
    m.identify("u1");
    m.track("game_start", { game: "jet" });
    m.syncAttribution();
    expect(calls).toEqual([["startTracking"], ["initPixels", cfg], ["trackPage", "/game/jet"], ["identify", "u1"], ["track", "game_start", { game: "jet" }], ["syncAttribution"]]);
    // 这一份自己什么都没做：没建 fbq，没记首次打开
    expect(win.fbq).toBeUndefined();
    // localTrack 不转交（先跑的那一份用它）
    m.localTrack.trackPage("/x");
    expect(calls).toHaveLength(6);
  });
});
