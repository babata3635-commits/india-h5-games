import { describe, expect, it } from "vitest";
import { cdnOrigin, rewriteIndexForCdn } from "../../../scripts/game-cdn.mjs";
import { gameCdn } from "./game-cdn";

const CDN = "https://cdn.example.net";
const HTML = `<!doctype html>
<html>
  <head>
    <title>Jugaad Jet</title>
    <script type="module" crossorigin src="./assets/index-abc.js"></script>
    <link rel="modulepreload" crossorigin href="../_shared/phaser-xyz.js">
  </head>
  <body>
    <div id="game"></div>
  </body>
</html>`;

/** 在假的页面里跑一遍改写后的加载脚本 */
function run(html: string, { search = "?host=x&auto=1", saved = {} as Record<string, string>, fetched = [] as string[] } = {}) {
  const made: Record<string, unknown>[] = [];
  const went: string[] = [];
  const timers: (() => void)[] = [];
  const doc = {
    createElement: (tag: string) => { const el = { tag }; made.push(el); return el; },
    head: { appendChild: () => {} }, body: { appendChild: () => {} },
  };
  const loc = { search, hash: "", pathname: "/games/jet/index.html", href: `https://sunqq.app/games/jet/index.html${search}`, replace: (u: string) => went.push(u) };
  const store = { getItem: (k: string) => saved[k] ?? null, setItem: (k: string, v: string) => { saved[k] = v; } };
  const perf = { getEntriesByType: () => fetched.map((name) => ({ name, responseEnd: 5 })) };
  const code = /<script>([\s\S]*)<\/script>/.exec(html)![1];
  new Function("document", "location", "sessionStorage", "performance", "setTimeout", code)(doc, loc, store, perf, (f: () => void) => timers.push(f));
  const script = made.find((e) => e.tag === "script") as { src: string; type: string; onload: () => void; onerror: () => void };
  const link = made.find((e) => e.tag === "link") as { href: string; rel: string };
  return { script, link, went, timers, saved };
}

describe("game cdn", () => {
  it("is off by default and on preview builds", () => {
    expect(cdnOrigin({})).toBe("");
    expect(cdnOrigin({ NEXT_PUBLIC_GAME_CDN: " " })).toBe("");
    expect(cdnOrigin({ NEXT_PUBLIC_GAME_CDN: CDN, CF_PAGES_BRANCH: "claude/x" })).toBe("");
    expect(cdnOrigin({ NEXT_PUBLIC_GAME_CDN: `${CDN}/`, CF_PAGES_BRANCH: "main" })).toBe(CDN);
  });

  it("refuses an address that is not a bare https origin", () => {
    for (const bad of ["cdn.example.net", "http://cdn.example.net", `${CDN}/games`, `${CDN}/?a=1`])
      expect(() => cdnOrigin({ NEXT_PUBLIC_GAME_CDN: bad })).toThrow();
  });

  it("covers every self-hosted game once it is on", () => {
    const env = { NEXT_PUBLIC_GAME_CDN: CDN };
    expect(gameCdn("/games/jet/index.html", env)).toBe(CDN);
    expect(gameCdn("/games/carrom/index.html", env)).toBe(CDN);
    expect(gameCdn("https://other.example/games/x/index.html", env)).toBe("");
    expect(gameCdn(undefined, env)).toBe("");
    expect(gameCdn("/games/jet/index.html", {})).toBe("");
  });

  it("loads the entry and the engine from the cdn", () => {
    const html = rewriteIndexForCdn(HTML, CDN, "jet");
    expect(html).not.toContain('src="./assets/');
    expect(html).not.toContain('<link rel="modulepreload"');
    const r = run(html);
    expect(r.script).toMatchObject({ type: "module", src: `${CDN}/games/jet/assets/index-abc.js` });
    expect(r.link).toMatchObject({ rel: "modulepreload", href: `${CDN}/games/_shared/phaser-xyz.js` });
    r.script.onload();
    r.timers.forEach((f) => f());
    expect(r.went).toEqual([]);
  });

  it("reopens the game on our own line when the cdn fails, once, and remembers it", () => {
    const html = rewriteIndexForCdn(HTML, CDN, "jet");
    const r = run(html);
    r.script.onerror();
    r.timers.forEach((f) => f());
    expect(r.went).toEqual(["/games/jet/index.html?host=x&auto=1&nocdn=1"]);
    for (const again of [run(html, { search: "?host=x&nocdn=1" }), run(html, { saved: r.saved })]) {
      expect(again.script.src).toBe("https://sunqq.app/games/jet/assets/index-abc.js");
      expect(again.link.href).toBe("https://sunqq.app/games/_shared/phaser-xyz.js");
      expect(again.timers).toEqual([]);
      again.script.onerror();
      expect(again.went).toEqual([]);
    }
  });

  it("gives up on a cdn that never answers, but not on a slow phone", () => {
    const html = rewriteIndexForCdn(HTML, CDN, "jet");
    const stuck = run(html, { fetched: ["https://sunqq.app/fonts/a.woff2"] });
    stuck.timers.forEach((f) => f());
    expect(stuck.went).toHaveLength(1);
    const slow = run(html, { fetched: [`${CDN}/games/jet/assets/index-abc.js`] });
    slow.timers.forEach((f) => f());
    expect(slow.went).toEqual([]);
  });

  it("stops the build instead of shipping a page it does not understand", () => {
    expect(() => rewriteIndexForCdn("<html><body></body></html>", CDN, "jet")).toThrow();
  });
});
