import { describe, expect, it } from "vitest";
import { LITE_GAMES, rewriteForLite } from "../../../scripts/lite-pages.mjs";

const chunk = (name: string, extra = "") => `<script src="/_next/static/chunks/${name}.js"${extra} async=""></script>`;
const HEAD = `<link rel="preload" as="image" href="/icons/icon.svg"/><link rel="stylesheet" href="/_next/static/css/a.css" data-precedence="next"/><link rel="preload" as="script" fetchPriority="low" href="/_next/static/chunks/webpack-1.js"/>${chunk("react")}${chunk("main-app")}${chunk("app/game/%5Bslug%5D/page-9")}`;
const BODY = `<div data-k24-loading="true">Loading…</div><iframe data-testid="game-frame"></iframe><script>window.__k24early={}</script><script>window.__k24boot={}</script><script src="/_next/static/chunks/polyfills-1.js" noModule=""></script>${chunk("webpack-1", ' id="_R_"')}<script>(self.__next_f=self.__next_f||[]).push([0])</script>`;
const PAGE = `<!DOCTYPE html><html><head>${HEAD}</head><body>${BODY}</body></html>`;

describe("rewriteForLite", () => {
  it("takes the lobby script tags out and hands their addresses to the small bundle", () => {
    const r = rewriteForLite(PAGE, "BUNDLE()", "jet");
    expect(r.skip).toBeUndefined();
    expect(r.chunks).toEqual([
      ["/_next/static/chunks/react.js", ""],
      ["/_next/static/chunks/main-app.js", ""],
      ["/_next/static/chunks/app/game/%5Bslug%5D/page-9.js", ""],
      ["/_next/static/chunks/webpack-1.js", "_R_"],
    ]);
    const html = r.html!;
    expect(html).not.toMatch(/<script[^>]*src="\/_next\/static\/chunks\/(react|main-app|webpack-1|app)/);
    // 预加载提示也拿掉了，图片的留着
    expect(html).not.toContain('as="script"');
    expect(html).toContain('<link rel="preload" as="image" href="/icons/icon.svg"/>');
    // 老浏览器的 polyfill、样式、Next 自己的内联数据都不动
    expect(html).toContain('polyfills-1.js" noModule=""');
    expect(html).toContain("/_next/static/css/a.css");
    expect(html).toContain("self.__next_f");
    // 小包放在 </body> 前面，配置在它前头
    expect(html.endsWith(`<script>window.__k24liteCfg=${JSON.stringify({ gameId: "jet", chunks: r.chunks })};/*lite*/BUNDLE()</script></body></html>`)).toBe(true);
  });

  it("is safe to run twice: the second run only swaps in the new bundle", () => {
    const once = rewriteForLite(PAGE, "OLD()", "jet").html!;
    const twice = rewriteForLite(once, "NEW()", "jet");
    expect(twice.chunks).toHaveLength(4);
    expect(twice.html).toBe(rewriteForLite(PAGE, "NEW()", "jet").html);
  });

  it("keeps the inline script from being cut short by its own text", () => {
    const html = rewriteForLite(PAGE, 'a="</script><!--x"', "jet").html!;
    expect(html).toContain('a="<\\/script><\\!--x"');
    expect(html.match(/<\/script>/g)!.length).toBe(PAGE.match(/<\/script>/g)!.length - 4 + 1);
  });

  it("leaves the page alone when it does not look as expected", () => {
    expect(rewriteForLite(PAGE.replace("window.__k24boot={}", ""), "B", "jet").skip).toMatch(/early scripts/);
    expect(rewriteForLite(PAGE.replace("window.__k24early={}", ""), "B", "jet").skip).toMatch(/early scripts/);
    expect(rewriteForLite(PAGE.replace('data-k24-loading="true"', ""), "B", "jet").skip).toMatch(/cover/);
    expect(rewriteForLite(PAGE.replace("</body>", ""), "B", "jet").skip).toMatch(/body/);
    expect(rewriteForLite(PAGE.replace(HEAD, ""), "B", "jet").skip).toMatch(/script tags/);
  });

  it("only the ad game uses it for now", () => {
    expect(LITE_GAMES).toEqual({ jet: "jet" });
  });
});
